import React, { useEffect, useState } from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import { getCachedSession } from "@/lib/supabase";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { 
  ChartContainer, 
  ChartLegend, 
  ChartLegendContent, 
  ChartTooltip, 
  ChartTooltipContent,
  type ChartConfig
} from "@/components/ui/chart";
import {
  AlertCircle,
  Eye,
  FileText,
  Globe,
  Inbox,
  Loader2,
  MousePointer2,
  RefreshCw,
  Smartphone,
  TrendingUp,
  Users
} from "lucide-react";

type Point = { date?: string; path?: string; platform?: string; views: number; visitors: number };
type Report = { summary: { views: number; visitors: number }; daily: Point[]; pages: Point[]; platforms: Point[] };

const API = (import.meta.env.VITE_API_URL as string | undefined) ?? `${window.location.origin.replace(/:\d+$/, "")}/api`;

const toLocalISOString = (d: Date) => {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export default function AdminPageViews() {
  const [from, setFrom] = useState(() => toLocalISOString(new Date(Date.now() - 29 * 86400000)));
  const [to, setTo] = useState(() => toLocalISOString(new Date()));
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(false);
    try {
      const session = await getCachedSession();
      const r = await fetch(`${API}/analytics/page-views?from=${from}&to=${to}`, {
        headers: { Authorization: `Bearer ${session?.access_token ?? ""}` }
      });
      if (r.ok) {
        setReport(await r.json());
      } else {
        setError(true);
      }
    } catch (e) {
      setError(true);
    }
    setLoading(false);
  };

  useEffect(() => { void load(); }, [from, to]);

  const preset = (days: number) => {
    const end = new Date();
    setTo(toLocalISOString(end));
    setFrom(toLocalISOString(new Date(end.getTime() - (days - 1) * 86400000)));
  };

  const chartConfig = {
    views: { label: "Visualizações", color: "#c9a84c" },
    visitors: { label: "Visitantes", color: "#0d1b2a" },
  } satisfies ChartConfig;

  return (
    <AdminShell>
      <main className="mx-auto w-full max-w-[1200px] p-4 md:p-6 lg:p-8 space-y-6 animate-in fade-in duration-300">
        
        {/* Header */}
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h2 className="text-2xl font-extrabold text-[#0d1b2a] tracking-tight">Analytics de Páginas</h2>
            <p className="text-sm text-gray-500 mt-1 font-medium">Visitas e visitantes da web e aplicativos próprios.</p>
          </div>
          
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex bg-white border border-gray-200 rounded-lg overflow-hidden shadow-sm">
              <button onClick={() => preset(7)} className="px-3 py-1.5 text-xs font-semibold hover:bg-gray-50 border-r border-gray-200 text-gray-600 transition-colors">7 dias</button>
              <button onClick={() => preset(30)} className="px-3 py-1.5 text-xs font-semibold hover:bg-gray-50 border-r border-gray-200 text-gray-600 transition-colors">30 dias</button>
              <button onClick={() => preset(90)} className="px-3 py-1.5 text-xs font-semibold hover:bg-gray-50 text-gray-600 transition-colors">90 dias</button>
            </div>
            
            <div className="flex items-center bg-white border border-gray-200 rounded-lg overflow-hidden shadow-sm focus-within:ring-2 focus-within:ring-[#c9a84c] focus-within:border-transparent transition-all">
              <input type="date" value={from} onChange={e => setFrom(e.target.value)} className="px-3 py-1.5 text-xs font-semibold text-gray-700 outline-none bg-transparent cursor-pointer" />
              <span className="text-gray-400 text-xs font-medium px-1">até</span>
              <input type="date" value={to} onChange={e => setTo(e.target.value)} className="px-3 py-1.5 text-xs font-semibold text-gray-700 outline-none bg-transparent cursor-pointer" />
            </div>
            
            <button 
              onClick={() => void load()} 
              disabled={loading}
              className="p-2 bg-white border border-gray-200 rounded-lg shadow-sm hover:bg-gray-50 transition-colors text-gray-600 disabled:opacity-50" 
              title="Atualizar"
            >
               <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#c9a84c]' : ''}`} />
            </button>
          </div>
        </header>

        {/* Content States */}
        {loading && !report ? (
          <div className="flex flex-col items-center justify-center py-32 text-gray-400 bg-white border border-gray-200 rounded-xl shadow-sm">
            <Loader2 className="w-8 h-8 animate-spin mb-4 text-[#c9a84c]" />
            <p className="text-sm font-semibold">Carregando relatório...</p>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center py-32 text-red-500 bg-red-50 rounded-xl border border-red-100">
            <AlertCircle className="w-10 h-10 mb-4" />
            <p className="text-sm font-bold">Não foi possível carregar o relatório.</p>
            <p className="text-xs text-red-400 mt-1 mb-4">Verifique sua conexão ou tente novamente mais tarde.</p>
            <button onClick={() => void load()} className="px-4 py-2 bg-white text-red-600 border border-red-200 rounded-lg text-sm font-bold shadow-sm hover:bg-red-50 transition-colors">Tentar novamente</button>
          </div>
        ) : !report ? (
          <div className="flex flex-col items-center justify-center py-32 text-gray-400 bg-white border border-gray-200 rounded-xl shadow-sm">
            <Inbox className="w-10 h-10 mb-4 opacity-50" />
            <p className="text-sm font-semibold">Nenhum dado encontrado para o período.</p>
          </div>
        ) : (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            
            {/* KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <KpiCard icon={<Eye className="w-6 h-6" />} label="Visualizações" value={report.summary.views} color="#4b6584" />
              <KpiCard icon={<Users className="w-6 h-6" />} label="Visitantes Únicos" value={report.summary.visitors} color="#c9a84c" />
              <KpiCard 
                icon={<MousePointer2 className="w-6 h-6" />} 
                label="Views por Visitante" 
                value={report.summary.visitors ? (report.summary.views / report.summary.visitors).toFixed(1) : "0"} 
                color="#166534" 
                isString 
              />
            </div>

            {/* Chart */}
            <section className="bg-white border border-gray-200 rounded-xl shadow-sm p-5 md:p-6">
              <h3 className="text-sm font-bold text-[#0d1b2a] uppercase tracking-wider mb-6 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#c9a84c]" />
                Tendência Diária
              </h3>
              
              <div className="h-[300px] w-full">
                {report.daily.length > 0 ? (
                  <ChartContainer config={chartConfig} className="h-full w-full">
                    <BarChart data={report.daily} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="#f3f4f6" strokeDasharray="4 4" />
                      <XAxis 
                        dataKey="date" 
                        tickLine={false} 
                        axisLine={false} 
                        tickMargin={12}
                        tick={{ fill: '#9ca3af', fontSize: 12, fontWeight: 500 }}
                        tickFormatter={(val: string) => {
                          if (!val) return "";
                          const parts = val.split('-');
                          if (parts.length === 3) return `${parts[2]}/${parts[1]}`;
                          return val;
                        }} 
                      />
                      <YAxis 
                        tickLine={false} 
                        axisLine={false} 
                        tick={{ fill: '#9ca3af', fontSize: 12, fontWeight: 500 }}
                        tickFormatter={(val: number) => val >= 1000 ? `${(val/1000).toFixed(1)}k` : val.toString()}
                      />
                      <ChartTooltip 
                        cursor={{ fill: '#f9fafb' }} 
                        content={<ChartTooltipContent indicator="dot" />} 
                      />
                      <ChartLegend content={<ChartLegendContent />} className="pt-4" />
                      <Bar dataKey="views" name="Visualizações" fill="var(--color-views)" radius={[4, 4, 0, 0]} maxBarSize={40} />
                      <Bar dataKey="visitors" name="Visitantes" fill="var(--color-visitors)" radius={[4, 4, 0, 0]} maxBarSize={40} />
                    </BarChart>
                  </ChartContainer>
                ) : (
                  <div className="h-full w-full flex items-center justify-center text-sm font-medium text-gray-400">
                    Sem dados para exibir no gráfico
                  </div>
                )}
              </div>
            </section>

            {/* Tables */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              <section className="lg:col-span-2 bg-white border border-gray-200 rounded-xl shadow-sm p-0 overflow-hidden flex flex-col">
                <div className="p-5 md:p-6 border-b border-gray-100 flex items-center gap-2 bg-gray-50/50">
                  <FileText className="w-4 h-4 text-[#c9a84c]" />
                  <h3 className="text-sm font-bold text-[#0d1b2a] uppercase tracking-wider">Páginas mais acessadas</h3>
                </div>
                
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gray-50/80">
                        <th className="py-3 px-5 text-xs font-bold text-gray-500 uppercase tracking-wider border-b border-gray-200">Caminho da Página</th>
                        <th className="py-3 px-5 text-xs font-bold text-gray-500 uppercase tracking-wider text-right w-32 border-b border-gray-200">Visualizações</th>
                        <th className="py-3 px-5 text-xs font-bold text-gray-500 uppercase tracking-wider text-right w-32 border-b border-gray-200">Visitantes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {report.pages.slice(0, 20).map((row, i) => (
                        <tr key={row.path || i} className="hover:bg-gray-50/50 transition-colors group">
                          <td className="py-3.5 px-5 text-sm text-[#0d1b2a] font-medium break-all group-hover:text-[#c9a84c] transition-colors">{row.path || '/'}</td>
                          <td className="py-3.5 px-5 text-sm text-gray-600 text-right font-mono font-medium">{row.views.toLocaleString("pt-BR")}</td>
                          <td className="py-3.5 px-5 text-sm text-gray-600 text-right font-mono font-medium">{row.visitors.toLocaleString("pt-BR")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {report.pages.length === 0 && (
                     <div className="text-center py-10 text-sm font-medium text-gray-400">Nenhum dado de páginas</div>
                  )}
                </div>
              </section>

              <section className="bg-white border border-gray-200 rounded-xl shadow-sm p-0 overflow-hidden flex flex-col">
                <div className="p-5 md:p-6 border-b border-gray-100 flex items-center gap-2 bg-gray-50/50">
                  <Globe className="w-4 h-4 text-[#c9a84c]" />
                  <h3 className="text-sm font-bold text-[#0d1b2a] uppercase tracking-wider">Plataformas</h3>
                </div>
                
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gray-50/80">
                        <th className="py-3 px-5 text-xs font-bold text-gray-500 uppercase tracking-wider border-b border-gray-200">Plataforma</th>
                        <th className="py-3 px-5 text-xs font-bold text-gray-500 uppercase tracking-wider text-right border-b border-gray-200">Views</th>
                        <th className="py-3 px-5 text-xs font-bold text-gray-500 uppercase tracking-wider text-right border-b border-gray-200">Visit.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {report.platforms.map((row, i) => (
                        <tr key={row.platform || i} className="hover:bg-gray-50/50 transition-colors">
                          <td className="py-3.5 px-5 text-sm text-[#0d1b2a] font-semibold capitalize flex items-center gap-2.5">
                            <PlatformIcon platform={row.platform || "web"} />
                            {row.platform || 'Desconhecida'}
                          </td>
                          <td className="py-3.5 px-5 text-sm text-gray-600 text-right font-mono font-medium">{row.views.toLocaleString("pt-BR")}</td>
                          <td className="py-3.5 px-5 text-sm text-gray-600 text-right font-mono font-medium">{row.visitors.toLocaleString("pt-BR")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {report.platforms.length === 0 && (
                     <div className="text-center py-10 text-sm font-medium text-gray-400">Nenhum dado de plataformas</div>
                  )}
                </div>
              </section>

            </div>
          </div>
        )}
      </main>
    </AdminShell>
  );
}

function KpiCard({ icon, label, value, color, isString = false }: { icon: React.ReactNode; label: string; value: number | string; color: string; isString?: boolean }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm flex items-center gap-4 transition-transform hover:-translate-y-0.5 duration-200">
      <div 
        className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0" 
        style={{ backgroundColor: `${color}15`, color }}
      >
        {icon}
      </div>
      <div>
        <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">{label}</p>
        <p className="text-2xl font-black text-[#0d1b2a] leading-none tracking-tight">
          {isString ? value : Number(value).toLocaleString("pt-BR")}
        </p>
      </div>
    </div>
  );
}

function PlatformIcon({ platform }: { platform: string }) {
  const p = platform.toLowerCase();
  if (p.includes('ios') || p.includes('apple') || p.includes('mac')) return <Smartphone className="w-[18px] h-[18px] text-gray-400" />;
  if (p.includes('android')) return <Smartphone className="w-[18px] h-[18px] text-emerald-500" />;
  if (p.includes('web') || p.includes('window') || p.includes('linux')) return <Globe className="w-[18px] h-[18px] text-blue-500" />;
  return <Globe className="w-[18px] h-[18px] text-gray-400" />;
}
