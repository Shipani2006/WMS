/** Loads a list of option strings once (for filter dropdowns). */
import { useEffect, useState } from 'react';
import { api } from '../../../services/api';

export function useRemoteOptions(url, pick) {
  const [options, setOptions] = useState([]);
  useEffect(() => { api.get(url).then((r) => setOptions(pick(r.data.data))).catch(() => setOptions([])); }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  return options;
}
