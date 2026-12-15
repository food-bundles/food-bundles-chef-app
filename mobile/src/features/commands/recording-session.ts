import { create } from 'zustand';
import type { CommandDto } from '@/api/commands-api';
import { commandTotal } from '@/domain/calculations/command-revenue';

interface RecordedCommand {
  id: string;
  number: number;
  dishNames: string[];
  /** Null when a dish has no selling price. */
  total: number | null;
  currency: string;
  recordedAt: Date;
}

interface RecordingSession {
  commands: RecordedCommand[];
  addCommand: (command: CommandDto) => void;
  clear: () => void;
}

/**
 * Tracks commands recorded in the current session for batch recording feedback.
 * Shows "N commands recorded" with running list after recording several commands.
 */
export const useRecordingSession = create<RecordingSession>((set) => ({
  commands: [],
  addCommand: (command) => {
    const dishNames = command.lines.map((line) => line.dish_name);
    const amount = commandTotal(command);
    const total = amount?.amount ?? null;
    const currency = amount?.currency ?? command.lines[0]?.unit_price_currency ?? '';

    set((state) => ({
      commands: [
        ...state.commands,
        {
          id: command.id,
          number: command.number,
          dishNames,
          total,
          currency,
          recordedAt: new Date(),
        },
      ],
    }));
  },
  clear: () => set({ commands: [] }),
}));
