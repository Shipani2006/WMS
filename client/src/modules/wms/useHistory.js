/** The "Searching Entry" list: the server searches all bills, not just the ones already on screen. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { wmsService } from './wmsService';

export function useHistory(kind = '') {
  const [history, setHistory] = useState([]);
  const [q, setQ] = useState('');
  const latest = useRef(0);
  const text = useRef('');
  text.current = q;
  const loadHistory = useCallback(() => {
    const mine = ++latest.current;
    // an older answer that arrives late is ignored
    return wmsService.list(text.current.trim(), kind).then((rows) => { if (mine === latest.current) setHistory(rows); }).catch(() => {});
  }, [kind]);
  useEffect(() => {
    const t = setTimeout(loadHistory, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, loadHistory]);
  return { history, q, setQ, loadHistory };
}
