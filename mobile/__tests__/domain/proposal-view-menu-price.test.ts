import type { ActionProposal } from '@/api/agent-api';
import { editableFields, proposalDetails, proposalTitle } from '@/features/agent/proposal-view';

/** Echoes the key and its options, so the test sees which string was chosen. */
const t = (key: string, options?: Record<string, unknown>): string =>
  options ? `${key} ${JSON.stringify(options)}` : key;

const proposal = (params: Record<string, unknown>): ActionProposal => ({
  action_type: 'add_menu_item',
  summary: '',
  params,
  reversible: true,
});

describe('add_menu_item card: the selling price is optional', () => {
  it('has no price in the title, the details or the form when the chef gave none', () => {
    const p = proposal({ name: 'Isombe', category: 'main' });
    expect(proposalTitle(p, t, 'en')).toBe('agent.card.title.addMenuItemNoPrice {"name":"Isombe"}');
    expect(proposalDetails(p, t, 'en').map((d) => d.label)).not.toContain('agent.card.price');
    expect(editableFields(p, t).map((f) => f.id)).toEqual(['name']);
  });

  it('keeps the price when the chef said one', () => {
    const p = proposal({ name: 'Chapati', selling_price: '500', selling_price_currency: 'RWF' });
    expect(proposalTitle(p, t, 'en')).toMatch(/^agent\.card\.title\.addMenuItem /);
    expect(proposalDetails(p, t, 'en').map((d) => d.label)).toContain('agent.card.price');
    expect(editableFields(p, t).map((f) => f.id)).toEqual(['name', 'selling_price']);
  });
});
