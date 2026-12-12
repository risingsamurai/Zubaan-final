// Name parsing in order creation (approved fix): the whole name is kept, never just the last word.
import { describe, it, expect } from 'vitest';
import { extractCustomerName, route } from './router';

describe('extractCustomerName — full names', () => {
  it('two-word names', () => {
    expect(extractCustomerName('Meena Joshi ka 5000 ka order')).toBe('Meena Joshi');
    expect(extractCustomerName('meena joshi ka 5000 ka order')).toBe('Meena Joshi');
    expect(extractCustomerName('Ramesh Patel ka 3000 ka order, 1000 advance')).toBe('Ramesh Patel');
    expect(extractCustomerName('Ramesh Patel ne 500 diye')).toBe('Ramesh Patel');
  });
  it('names with ji', () => {
    expect(extractCustomerName('sharma ji 2000 ka')).toBe('Sharma ji');
    expect(extractCustomerName('Meena Joshi ji 4000 ka order')).toBe('Meena Joshi ji');
    expect(extractCustomerName('gupta ji ne 1000 diya')).toBe('Gupta ji');
  });
  it('single names', () => {
    expect(extractCustomerName('rahul ne 500 diye')).toBe('Rahul');
    expect(extractCustomerName('naya order Meena ka 2000')).toBe('Meena');
  });
  it('names next to numbers', () => {
    expect(extractCustomerName('Ravi 500')).toBe('Ravi');
    expect(extractCustomerName('Ravi Kumar 2000, advance 500')).toBe('Ravi Kumar');
    expect(extractCustomerName('Ravi teen hazaar ka order')).toBe('Ravi');
  });
  it('Hindi script names', () => {
    expect(extractCustomerName('मीना जोशी का 5000 का ऑर्डर')).toBe('मीना जोशी');
    expect(extractCustomerName('मीना जी 2000 का')).toBe('मीना जी');
  });
  it('no name: words that are not names are never taken', () => {
    expect(extractCustomerName('naya order')).toBeNull();
    expect(extractCustomerName('aaj ka hisaab')).toBeNull();
    expect(extractCustomerName('5000 ka order')).toBeNull();
  });
  it('the order the router builds carries the full name', () => {
    const r = route('Meena Joshi ka 5000 ka order, 1000 advance');
    expect(r.intent).toBe('order.new');
    expect(r.entities.customer_name).toBe('Meena Joshi');
    expect(r.entities.total_amount).toBe(5000);
  });
});
