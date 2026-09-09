import React, { createContext, useContext, useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";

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
  hasPermission: (perm: string) => boolean;
}

const AdminAccessContext = createContext<AdminAccessContextType | null>(null);
const EMPTY_ACCESS: AdminAccessData = { is_super_admin: false, permissions: [], roles: [] };

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? `${window.location.origin.replace(/:\d+$/, "")}/api`;

export function AdminAccessProvider({ children }: { children: React.ReactNode }) {
  const { session, user } = useAuth();
  const [data, setData] = useState<AdminAccessData>(EMPTY_ACCESS);
  const [isLoading, setIsLoading] = useState(true);
  const [location] = useLocation();

  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    setData(EMPTY_ACCESS);

    async function load() {
      if (!location.startsWith("/admin") || !session?.access_token || !user?.id) {
        if (current) setIsLoading(false);
        return;
      }

      setIsLoading(true);
      try {
        const res = await fetch(`${API_BASE}/admin/access/me`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`Admin access request failed (${res.status})`);
        const json = await res.json() as AdminAccessData;
        if (current) setData(json);
      } catch (err) {
        if (current && !controller.signal.aborted) {
          setData(EMPTY_ACCESS);
          console.error("AdminAccess fetch failed", err);
        }
      } finally {
        if (current) setIsLoading(false);
      }
    }

    void load();
    return () => {
      current = false;
      controller.abort();
    };
  }, [location, session?.access_token, user?.id]);

  return (
    <AdminAccessContext.Provider value={{
      ...data,
      isLoading,
       hasPermission: (perm) => data.is_super_admin || data.permissions.includes(perm) ||
         (perm === "finance.read" && data.permissions.includes("finance.manage"))
    }}>
      {children}
    </AdminAccessContext.Provider>
  );
}

export function useAdminAccess() {
  const ctx = useContext(AdminAccessContext);
  if (!ctx) throw new Error("useAdminAccess must be used within AdminAccessProvider");
  return ctx;
}
