import React from 'react';
import {
  BatteryLow,
  Bell,
  Check,
  Circle,
  CircleDot,
  Coffee,
  Compass,
  CornerUpRight,
  Hourglass,
  Shuffle,
  Target,
  Zap,
} from 'lucide-react';
import { DerailReason, OutcomeMatch, WorkDepth } from '../types';

export const DepthIcon: React.FC<{
  depth: WorkDepth;
  className?: string;
}> = ({ depth, className = 'w-4 h-4' }) => {
  if (depth === 'deep') return <Target className={className} />;
  if (depth === 'shallow') return <Zap className={className} />;
  return <Coffee className={className} />;
};

export const OutcomeIcon: React.FC<{
  outcome: OutcomeMatch;
  className?: string;
}> = ({ outcome, className = 'w-4 h-4' }) => {
  if (outcome === 'matched') return <Check className={className} />;
  if (outcome === 'partial') return <CircleDot className={className} />;
  if (outcome === 'pivoted') return <CornerUpRight className={className} />;
  return <Circle className={className} />;
};

export const DerailIcon: React.FC<{
  reason: DerailReason;
  className?: string;
}> = ({ reason, className = 'w-3.5 h-3.5' }) => {
  switch (reason) {
    case 'interruption':
      return <Bell className={className} />;
    case 'distraction':
      return <Compass className={className} />;
    case 'overestimated':
      return <Hourglass className={className} />;
    case 'low_energy':
      return <BatteryLow className={className} />;
    case 'reprioritized':
      return <Shuffle className={className} />;
  }
};
