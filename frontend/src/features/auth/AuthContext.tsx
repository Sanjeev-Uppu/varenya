
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { Session } from "@supabase/supabase-js";
import { supabase } from "../../lib/supabase";

interface Ctx {
  session: Session | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthCtx = createContext<Ctx>({
  session: null,
  loading: true,
  signOut: async () => {},
});

export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;

    let authEventReceived = false;

    // Subscribe first so authentication changes are not missed.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      authEventReceived = true;

      if (mountedRef.current) {
        setSession(newSession);
        setLoading(false);
      }
    });

    // Restore the existing session after registering the listener.
    const initializeSession = async () => {
      try {
        const { data, error } = await supabase.auth.getSession();

        if (error) {
          console.error(
            "Unable to restore authentication session:",
            error.message
          );
        }

        // Do not overwrite a newer authentication event.
        if (mountedRef.current && !authEventReceived) {
          setSession(data?.session ?? null);
          setLoading(false);
        }
      } catch (error) {
        console.error("Session initialization failed:", error);

        if (mountedRef.current && !authEventReceived) {
          setSession(null);
          setLoading(false);
        }
      }
    };

    void initializeSession();

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
    };
  }, []);

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();

    if (error) {
      throw error;
    }

    setSession(null);
  };

  return (
    <AuthCtx.Provider
      value={{
        session,
        loading,
        signOut,
      }}
    >
      {children}
    </AuthCtx.Provider>
  );
}
