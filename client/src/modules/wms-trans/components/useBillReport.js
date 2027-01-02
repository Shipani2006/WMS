/** Runs the bill report search; keeps rows, loading and error for the report pages. */
import { useState } from 'react';
import { getErrorMessage } from '../../../services/api';
import { reportService } from '../services/mastersToolsService';

export function useBillReport() {
  const [state, setState] = useState({ items: null, truncated: false, loading: false, error: '' });
  async function search(params) {
    setState((s) => ({ ...s, loading: true, error: '' }));
    try {
      const data = await reportService.bills(params);
      setState({ items: data.items, truncated: data.truncated, loading: false, error: '' });
    } catch (e) {
      setState({ items: null, truncated: false, loading: false, error: getErrorMessage(e, "Couldn't load the report.") });
    }
  }
  return { ...state, search };
}

export const kg = (n) => Number(n || 0).toLocaleString('en-IN');
export const sum = (rows, k) => rows.reduce((a, r) => a + r[k], 0);
export const groupBy = (rows, fn) => { const m = new Map(); for (const r of rows) { const k = fn(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return [...m.entries()]; };
