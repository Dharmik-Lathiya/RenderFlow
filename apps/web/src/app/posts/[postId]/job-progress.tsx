'use client';

import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { jobSchema, type Job } from '@renderflow/api-client';
import { z } from 'zod';

import { Badge, Button, LiveRegion } from '../../../components/ui';
import { API_BASE_URL, eventStreamUrl } from '../../../lib/api-url';
import styles from '../../../components/ui.module.css';

/**
 * Live generation progress.
 *
 * The SSE stream is the reason this is a hook and not a `setInterval`: the API
 * pushes a checkpoint per stage (PROJECT.md section 4), and polling would show
 * the same thing the pipeline already knows, a second later, at the cost of a
 * request per tick per user.
 *
 * Three things it has to get right, all of which are invisible until they are
 * wrong:
 *
 *  - **It reconnects.** A dropped stream is the normal case, not the exception -
 *    a phone in a lift, a laptop lid. The effect re-subscribes, and the poll
 *    below covers the gap.
 *  - **It falls back.** If the browser refuses the stream (no EventSource, a
 *    proxy that buffers), progress still updates by polling. A feature that
 *    degrades to nothing is worse than one that degrades.
 *  - **It announces, not just renders.** A progress bar moving is invisible to a
 *    screen reader, so every stage change goes to a live region.
 */

/** Pipeline stages in the order a job runs them. */
const STAGES = ['PLAN', 'SCRIPT', 'IMAGE', 'VOICE', 'RENDER'] as const;

/**
 * The stages a job will actually run, by kind.
 *
 * Hard-coding the reel pipeline here made a festival job display a VOICE step
 * that never runs, so the bar could never reach 100% and the UI implied a stage
 * had been skipped. The server owns the real sequence; this mirrors only the
 * kinds whose sequence differs from the default.
 */
const STAGES_BY_KIND: Readonly<Record<string, readonly string[]>> = {
  FESTIVAL_IMAGE: ['PLAN', 'SCRIPT', 'IMAGE'],
  FESTIVAL_REEL: ['PLAN', 'SCRIPT', 'IMAGE', 'RENDER'],
};

/** Once a job reaches one of these, neither the stream nor the poll can help. */
const TERMINAL_STATUSES = new Set(['COMPLETED', 'FAILED', 'CANCELLED']);

/**
 * A stream can end without the job ending. Validate the frame before trusting
 * it: `done` means completion only when it names a terminal status; a transport
 * deadline arrives as `stream-end` and must keep the watcher alive.
 */
const donePayloadSchema = z.object({ status: z.string() });
const streamEndPayloadSchema = z.object({ reason: z.string() });
const streamErrorPayloadSchema = z.object({ message: z.string() });

/**
 * The server's `message` is an internal error string and may contain database
 * or provider details. The browser acknowledges the frame with a safe notice
 * instead of echoing it.
 */
export const STREAM_ERROR_NOTICE = 'Live progress is retrying after a server error.';

function eventPayload(event: Event): unknown {
  const raw = (event as MessageEvent<string>).data;
  if (typeof raw !== 'string') {
    return null;
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

/**
 * Reservation happens before the job starts and capture/refund happens inside
 * the worker. The shell and the festival studio read two different queries for
 * the same wallet, so both must be refreshed at every boundary.
 */
function refreshBalances(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: ['me'] });
  void client.invalidateQueries({ queryKey: ['credits'] });
}

function stagesForJob(job: Job | null): readonly string[] {
  return job === null ? STAGES : (STAGES_BY_KIND[job.kind] ?? STAGES);
}

export interface JobProgress {
  job: Job | null;
  stage: string | null;
  completed: string[];
  /** True while the stream or the poll is waiting on the first byte. */
  connecting: boolean;
  /** Generic notice after a server `error` frame; cleared on recovery. */
  streamError: string | null;
}

export function useJobProgress(jobId: string | null): JobProgress {
  const queryClient = useQueryClient();
  const [job, setJob] = useState<Job | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);

  /**
   * Kept in a ref, not state: changing it must NOT re-run the effect that
   * subscribes, or every checkpoint would tear down and rebuild the stream.
   */
  const seen = useRef(new Set<string>());

  // A non-null id means the API has already reserved credits. Refresh once now
  // so the sidebar/estimate cannot keep showing the pre-reservation balance.
  useEffect(() => {
    if (jobId !== null) {
      refreshBalances(queryClient);
    }
  }, [jobId, queryClient]);

  useEffect(() => {
    if (jobId === null) {
      setJob(null);
      setStreamError(null);
      seen.current = new Set();
      return;
    }

    let cancelled = false;
    let source: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;

    // Regeneration returns a new job id. The old checkpoints belong to a job
    // that no longer exists, so they must not be shown as progress for this one.
    seen.current = new Set();
    setJob(null);
    setStreamError(null);
    setConnecting(true);

    const closeSource = (): void => {
      source?.close();
      source = null;
    };

    const stopPolling = (): void => {
      if (poll !== null) {
        clearInterval(poll);
        poll = null;
      }
    };

    const stopAll = (): void => {
      closeSource();
      stopPolling();
    };

    const absorb = (next: Job): void => {
      if (cancelled) {
        return;
      }
      // Checkpoints arrive by stage name. Adding them to a set rather than
      // assigning means a redelivered or replayed event does not move the bar
      // backwards.
      for (const stage of next.completedStages) {
        seen.current.add(stage);
      }
      setJob({ ...next, completedStages: [...seen.current] });
      setConnecting(false);
      setStreamError(null);

      // A terminal job cannot emit another checkpoint. Leaving the fallback
      // poll running here was a request every two seconds for the rest of the
      // page's life, even after the `done` event closed the stream.
      if (TERMINAL_STATUSES.has(next.status)) {
        stopAll();
        refreshBalances(queryClient);
      }
    };

    /**
     * The backstop, and the only path if EventSource is unavailable.
     *
     * `pollMs` is generous on purpose: this exists to catch a missed event, not
     * to be the primary mechanism.
     */
    const startPolling = (): void => {
      if (poll !== null) {
        return;
      }
      poll = setInterval(() => {
        void fetch(`${API_BASE_URL}/jobs/${jobId}`, { credentials: 'include' })
          .then(async (response) => {
            if (!response.ok) {
              return null;
            }
            // The poll crosses the same HTTP boundary as the API client. Parse
            // it with the generated schema rather than casting an unchecked
            // object into `Job`.
            const parsed = jobSchema.safeParse(await response.json());
            return parsed.success ? parsed.data : null;
          })
          .then((next) => {
            if (next !== null) {
              absorb(next);
            }
          })
          .catch(() => {
            // Offline or mid-restart. The next tick tries again; there is
            // nothing useful to say on every failure.
          });
      }, 2_000);
    };

    if (typeof window !== 'undefined' && typeof EventSource !== 'function') {
      // No EventSource at all. Polling is not a degraded experience here, it is
      // the whole experience, and pretending otherwise would leave the bar stuck
      // at zero with no explanation.
      startPolling();
      setConnecting(false);
    } else {
      source = new EventSource(eventStreamUrl(`/jobs/${jobId}/events`), {
        withCredentials: true,
      });

      source.addEventListener('progress', (event) => {
        try {
          absorb(jobSchema.parse(JSON.parse((event as MessageEvent<string>).data)));
          // A checkpoint means the recovered stream is delivering data. Two
          // sources for the same job would just duplicate requests.
          stopPolling();
        } catch {
          // A malformed frame is the server's problem, not the user's; the poll
          // will produce a correct one shortly.
        }
      });

      source.addEventListener('open', () => {
        // EventSource reconnects on its own. Once it is back, the backstop has
        // done its job; a future `error` can start it again if the stream drops.
        if (!cancelled) {
          stopPolling();
          setStreamError(null);
        }
      });

      source.addEventListener('error', (event: Event) => {
        // A queued event can arrive after the effect was cleaned up (job id
        // change, navigation). Restarting a poll then would leak a request for
        // the rest of the page's life.
        if (cancelled) {
          return;
        }
        // The same DOM event covers a native transport drop and the server's
        // `error` frame. Only a frame with a JSON message is a server failure;
        // a native drop has no `data` and must not fabricate one.
        if (streamErrorPayloadSchema.safeParse(eventPayload(event)).success) {
          setStreamError(STREAM_ERROR_NOTICE);
        }
        // Fires on drop AND on a refused connection, so polling starts either
        // way. `source` is left to reconnect on its own until a terminal event.
        startPolling();
      });

      source.addEventListener('done', (event) => {
        const payload = donePayloadSchema.safeParse(eventPayload(event));

        // Only a job outcome stops the watcher. An unparseable or nonterminal
        // `done` is a stream close, not a result: keep polling and let
        // EventSource reconnect rather than freezing on a half-finished job.
        if (payload.success && TERMINAL_STATUSES.has(payload.data.status)) {
          stopAll();
          if (!cancelled) {
            setConnecting(false);
            refreshBalances(queryClient);
          }
          return;
        }
        startPolling();
      });

      source.addEventListener('stream-end', (event) => {
        const payload = streamEndPayloadSchema.safeParse(eventPayload(event));

        // The server's 120s safety deadline. It says nothing about the job, so
        // the fallback poll continues until a terminal checkpoint arrives.
        if (payload.success && payload.data.reason === 'timeout') {
          startPolling();
        }
      });
    }

    return () => {
      cancelled = true;
      stopAll();
    };
  }, [jobId, queryClient]);

  const completed = job?.completedStages ?? [];

  return {
    job,
    stage: job?.stage ?? null,
    completed,
    connecting,
    streamError,
  };
}

export function JobProgressView({
  progress,
  onCancel,
}: {
  progress: JobProgress;
  onCancel?: () => void;
}) {
  const { job, completed, connecting, streamError } = progress;
  const notice = streamError === null ? null : <ErrorNotice message={streamError} />;

  if (job === null) {
    return (
      <>
        {notice}
        {connecting ? <p className={styles.cardDescription}>Starting…</p> : null}
      </>
    );
  }

  const terminal = TERMINAL_STATUSES.has(job.status);
  const tone =
    job.status === 'CANCELLED' || job.status === 'FAILED' ? 'bad' : terminal ? 'good' : 'neutral';
  const done = completed.length;
  const stages = stagesForJob(job);

  return (
    <div>
      {notice}
      <div className={styles.row} style={{ justifyContent: 'space-between' }}>
        <Badge tone={tone}>{job.status}</Badge>
        {onCancel !== undefined && !terminal && (
          <Button variant="ghost" onClick={onCancel}>
            Stop
          </Button>
        )}
      </div>

      {!terminal && (
        <div
          className={styles.progress}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={stages.length}
          aria-valuenow={done}
          aria-label="Generation progress"
        >
          <div
            className={styles.progressFill}
            style={{ width: `${Math.round((done / stages.length) * 100)}%` }}
          />
        </div>
      )}

      <ol className={styles.list}>
        {stages.map((stage) => {
          const reached = completed.includes(stage);
          const current = !terminal && job.stage === stage;

          return (
            <li key={stage} className={styles.listItem}>
              <span>{stage.toLowerCase()}</span>
              <Badge tone={reached ? 'good' : current ? 'info' : 'neutral'}>
                {reached ? 'done' : current ? 'running' : 'waiting'}
              </Badge>
            </li>
          );
        })}
      </ol>

      {job.error !== null && <ErrorNotice message={job.error} />}

      {/*
        Announced, not just drawn. A progress bar moving is invisible to a
        screen reader, and this is the only signal that something is happening.
      */}
      <LiveRegion
        message={
          terminal
            ? job.status === 'COMPLETED'
              ? 'Generation complete'
              : job.status === 'CANCELLED'
                ? 'Generation cancelled'
                : `Generation failed: ${job.error ?? 'unknown reason'}`
            : `${job.stage ?? 'starting'} running, ${done} of ${stages.length} stages complete`
        }
      />
    </div>
  );
}

function ErrorNotice({ message }: { message: string }) {
  return (
    <div className={styles.errorNotice} role="alert">
      <p>{message}</p>
    </div>
  );
}
