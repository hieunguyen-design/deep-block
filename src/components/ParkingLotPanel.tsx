import React, { useState } from 'react';
import {
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  Plus,
  Trash2,
} from 'lucide-react';
import { ParkingLotItem } from '../types';

interface ParkingLotPanelProps {
  items: ParkingLotItem[];
  onAdd: (text: string) => void;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  onScheduleAsShallow: (item: ParkingLotItem) => void;
}

export const ParkingLotPanel: React.FC<ParkingLotPanelProps> = ({
  items,
  onAdd,
  onToggle,
  onDelete,
  onScheduleAsShallow,
}) => {
  const [input, setInput] = useState('');
  const [collapsed, setCollapsed] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    onAdd(input.trim());
    setInput('');
  };

  const openCount = items.filter((i) => !i.resolved).length;

  return (
    <div className="swiss-card">
      <div className="px-5 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Lightbulb className="w-4 h-4 text-neutral-500" />
          <h3 className="text-xs font-semibold uppercase tracking-wider">
            Brain Dump
          </h3>
          {openCount > 0 && (
            <span className="text-[11px] font-mono-time text-[#FF3B1D] font-medium">
              {openCount}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          title={collapsed ? 'Expand brain dump' : 'Collapse brain dump'}
          aria-label="Toggle brain dump list"
          className="p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100"
        >
          {collapsed ? (
            <ChevronDown className="w-4 h-4" />
          ) : (
            <ChevronUp className="w-4 h-4" />
          )}
        </button>
      </div>

      {!collapsed && (
        <div className="px-5 pb-5 space-y-3 swiss-rule-t pt-3.5">
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Save a thought for later..."
              className="flex-1 bg-transparent border-b border-neutral-300 dark:border-neutral-700 py-1.5 text-xs focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
            />
            <button
              type="submit"
              title="Add note"
              aria-label="Add note"
              className="p-1.5 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>

          {items.length > 0 && (
            <ul className="divide-y divide-[#dfddd6]/60 dark:divide-[#262626] max-h-56 overflow-y-auto">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="group py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => onToggle(item.id)}
                    className={`flex items-center gap-2.5 text-left flex-1 min-w-0 ${
                      item.resolved ? 'text-neutral-400 line-through' : ''
                    }`}
                  >
                    <span
                      className={`w-3.5 h-3.5 border flex items-center justify-center shrink-0 ${
                        item.resolved
                          ? 'bg-neutral-900 dark:bg-neutral-200 border-neutral-900 dark:border-neutral-200 text-white dark:text-neutral-900'
                          : 'border-neutral-400'
                      }`}
                    >
                      {item.resolved && <Check className="w-2.5 h-2.5" />}
                    </span>
                    <span className="truncate">{item.text}</span>
                  </button>

                  <div className="flex items-center gap-1 shrink-0 opacity-60 group-hover:opacity-100 transition-opacity">
                    {!item.resolved && (
                      <button
                        type="button"
                        onClick={() => onScheduleAsShallow(item)}
                        title="Schedule as a 30m task block"
                        className="p-1 hover:text-[#FF3B1D] transition-colors"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDelete(item.id)}
                      title="Delete"
                      className="p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
