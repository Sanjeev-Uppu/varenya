import { useEffect, useState } from "react";
import { api, errorMessage } from "./api";

export function useFetch<T>(url: string, params?: object) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const key = url + JSON.stringify(params ?? {});
  useEffect(() => {
    let live = true;
    setLoading(true);
    api.get<T>(url, { params }).then((r) => live && (setData(r.data), setError(null)))
      .catch((e) => live && setError(errorMessage(e))).finally(() => live && setLoading(false));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { data, error, loading };
}
