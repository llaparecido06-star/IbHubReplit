import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { guardedFetch, getSessionSafe } from "@/services/api/_shared";
import { API_URL } from "@/constants/backendConfig";

export interface AdminRole {
  id: string;
  name: string;
}

export interface AdminAccessData {
  is_super_admin: boolean;
  permissions: string[];
  roles: AdminRole[];
}

export interface AdminAccessContextType extends AdminAccessData {
  isLoading: boolean;
  error: Error | null;
  hasPermission: (permission: string) => boolean;
  hasAnyAdminAccess: boolean;
}

const EMPTY_ACCESS: AdminAccessData = {
  is_super_admin: false,
  permissions: [],
  roles: [],
};

const AdminAccessContext = createContext<AdminAccessContextType | null>(null);

export function AdminAccessProvider({ children }: { children: React.ReactNode }) {
  const { session, user } = useAuth();
  const [data, setData] = useState<AdminAccessData>(EMPTY_ACCESS);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let current = true;
    setData(EMPTY_ACCESS);
    setError(null);

    if (!session?.access_token || !user?.id) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const fallbackToken = session.access_token;
    async function loadAccess() {
      try {
        const { data: sessionData } = await getSessionSafe();
        const token = sessionData.session?.access_token ?? fallbackToken;
        const response = await guardedFetch(`${API_URL}/admin/access/me`, {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        });
        if (!response.ok) {
          throw new Error(`Admin access request failed (${response.status})`);
        }
        const json = (await response.json()) as Partial<AdminAccessData>;
        if (current) {
          setData({
            is_super_admin: json.is_super_admin === true,
            permissions: Array.isArray(json.permissions) ? json.permissions : [],
            roles: Array.isArray(json.roles) ? json.roles : [],
          });
        }
      } catch (cause) {
        if (current) {
          setData(EMPTY_ACCESS);
          setError(cause instanceof Error ? cause : new Error("Unable to load admin access"));
        }
      } finally {
        if (current) setIsLoading(false);
      }
    }

    void loadAccess();
    return () => {
      current = false;
    };
  }, [session?.access_token, user?.id]);

  const value = useMemo<AdminAccessContextType>(() => {
    const hasPermission = (permission: string) =>
      data.is_super_admin ||
      data.permissions.includes(permission) ||
      (permission === "finance.read" && data.permissions.includes("finance.manage"));

    return {
      ...data,
      isLoading,
      error,
      hasPermission,
      hasAnyAdminAccess: data.is_super_admin || data.permissions.length > 0,
    };
  }, [data, error, isLoading]);

  return <AdminAccessContext.Provider value={value}>{children}</AdminAccessContext.Provider>;
}

export function useAdminAccess(): AdminAccessContextType {
  const context = useContext(AdminAccessContext);
  if (!context) {
    throw new Error("useAdminAccess must be used within AdminAccessProvider");
  }
  return context;
}