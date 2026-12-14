/**
 * Command revenue calculations.
 *
 * Selling prices are optional, so a line may have no price. A total is only given
 * when every line has one: a partial sum (or 0) would show the chef a wrong number.
 */
import type { CommandDto, CommandLineDto } from '@/api/commands-api';

/** A money amount in one currency. */
export interface CommandAmount {
  amount: number;
  currency: string;
}

/** The line's amount for `qty` portions (default: its ordered qty), or null when it has no price. */
export function lineAmount(line: CommandLineDto, qty: number = line.qty): number | null {
  if (line.unit_price === null) return null;
  const price = Number(line.unit_price);
  return Number.isFinite(price) ? price * qty : null;
}

/**
 * Total of a command, or null when it has no lines or any line has no price.
 * With `accepted`, a partly accepted line counts only its accepted portions.
 */
export function commandTotal(
  command: CommandDto,
  { accepted = false }: { accepted?: boolean } = {},
): CommandAmount | null {
  const first = command.lines[0];
  if (!first) return null;
  let amount = 0;
  for (const line of command.lines) {
    const qty = accepted ? (line.accepted_qty ?? line.qty) : line.qty;
    const value = lineAmount(line, qty);
    if (value === null) return null;
    amount += value;
  }
  return { amount, currency: first.unit_price_currency };
}

/** Calculate total revenue for a single command. Null if no lines or a line has no price. */
export function calculateCommandRevenue(command: CommandDto): CommandAmount | null {
  return commandTotal(command);
}

/**
 * Calculate total revenue for multiple commands (must all use same currency).
 * Commands with no lines are skipped. Null when nothing is left, or when any command
 * has a line without a price.
 */
export function calculateCommandsRevenue(commands: CommandDto[]): CommandAmount | null {
  let total: CommandAmount | null = null;
  for (const command of commands) {
    if (command.lines.length === 0) continue;
    const revenue = calculateCommandRevenue(command);
    if (revenue === null) return null;
    total = total
      ? { amount: total.amount + revenue.amount, currency: total.currency }
      : revenue;
  }
  return total;
}
