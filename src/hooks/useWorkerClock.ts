import { useEffect, useState } from 'react';
import { getNowMinutesExact, toDateKey } from '../utils/time';

export interface ClockSnapshot {
  now: Date;
  nowDateKey: string;
  nowSecondsOfDay: number;
  nowMinutesExact: number;
}

function makeSnapshot(): ClockSnapshot {
  const now = new Date();
  return {
    now,
    nowDateKey: toDateKey(now),
    nowSecondsOfDay:
      now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds(),
    nowMinutesExact: getNowMinutesExact(now),
  };
}

/**
 * Uses a dedicated Web Worker interval so backgrounded browser tabs
 * still fire end-of-block notifications right on time without throttling.
 */
export function useWorkerClock(): ClockSnapshot {
  const [snapshot, setSnapshot] = useState<ClockSnapshot>(makeSnapshot);

  useEffect(() => {
    let worker: Worker | null = null;
    let fallbackTimer: number | null = null;

    try {
      const workerCode = `
        let timer = setInterval(() => {
          postMessage('tick');
        }, 1000);
        onmessage = (e) => {
          if (e.data === 'stop') clearInterval(timer);
        };
      `;
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      worker = new Worker(url);
      worker.onmessage = () => {
        setSnapshot(makeSnapshot());
      };
      URL.revokeObjectURL(url);
    } catch {
      fallbackTimer = window.setInterval(() => {
        setSnapshot(makeSnapshot());
      }, 1000);
    }

    return () => {
      if (worker) {
        worker.postMessage('stop');
        worker.terminate();
      }
      if (fallbackTimer !== null) {
        clearInterval(fallbackTimer);
      }
    };
  }, []);

  return snapshot;
}
