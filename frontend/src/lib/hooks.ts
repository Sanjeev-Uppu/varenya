
import { useEffect, useState } from "react";
import { api, errorMessage } from "./api";

export function useFetch<T>(url: string, params?: object) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const key = url + JSON.stringify(params ?? {});

  useEffect(() => {
    let active = true;

    const controller = new AbortController();

    async function fetchData() {
      setLoading(true);
      setError(null);
      setData(null);

      try {
        const response = await api.get<T>(url, {
          params,
          signal: controller.signal,
        });

        if (active) {
          setData(response.data);
        }
      } catch (err) {
        if (active && !controller.signal.aborted) {
          setError(errorMessage(err));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void fetchData();

    return () => {
      active = false;
      controller.abort();
    };
    // key represents the URL and serialized parameters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { data, error, loading };
}
