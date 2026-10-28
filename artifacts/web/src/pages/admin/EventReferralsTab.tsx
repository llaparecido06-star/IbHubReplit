import React, { useState, useEffect, useCallback, useRef } from "react";
import { 
  Users, CheckCircle2, Link as LinkIcon, Activity, Copy, 
  Edit, MoreHorizontal, MousePointerClick, RefreshCw, AlertCircle, Plus, Search,
  X
} from "lucide-react";
import {
  fetchEventReferrals,
  createEventReferral,
  updateEventReferral,
  fetchAdminUsers,
  type EventReferral,
  type AdminUser
} from "@/services/adminApi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { useToast } from "@/hooks/use-toast";
import { formatReferralConversionRate } from "@/lib/referralConversion";

function StatCard({ title, value, icon, color = 'navy' }: { title: string, value: number | string, icon: React.ReactNode, color?: 'navy'|'wine'|'gold'|'gray' }) {
  const isDark = color === 'navy' || color === 'wine';
  const colorClasses = {
    navy: "bg-white border-[#e8eaed] text-[#0d1b2a]",
    wine: "bg-[#722f37] border-[#722f37] text-white",
    gold: "bg-[#c9a84c] border-[#c9a84c] text-white",
    gray: "bg-gray-50 border-gray-200 text-gray-700"
  };
  
  return (
    <div className={`p-4 rounded-xl border shadow-sm flex items-center justify-between transition-transform hover:-translate-y-0.5 ${colorClasses[color]}`}>
      <div>
        <div className={`text-xs font-bold uppercase tracking-wider mb-1 ${isDark ? 'text-gray-500' : (color === 'gold' ? 'text-white/90' : 'text-gray-500')}`}>
          {title}
        </div>
        <div className="text-2xl font-black">{value}</div>
      </div>
      <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${isDark ? 'bg-gray-100 text-[#0d1b2a]' : 'bg-white/20 text-current'}`}>
        {React.cloneElement(icon as React.ReactElement<{ className?: string }>, { className: "w-5 h-5" })}
      </div>
    </div>
  );
}

function UserCombobox({ 
  value, 
  onChange, 
  onClear 
}: { 
  value: { id: string; name: string } | null; 
  onChange: (user: { id: string; name: string }) => void; 
  onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(false);
  const searchTimeout = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (!open) return;
    const fetchUsers = async () => {
      setLoading(true);
      try {
        const data = await fetchAdminUsers({ search });
        setUsers(data || []);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    searchTimeout.current = setTimeout(fetchUsers, 400);

    return () => {
      if (searchTimeout.current) clearTimeout(searchTimeout.current);
    };
  }, [search, open]);

  return (
    <div className="flex items-center gap-2 w-full">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="flex-1 justify-between bg-white overflow-hidden"
          >
            <span className="truncate">
              {value ? value.name : "Vincular a um usuário (opcional)"}
            </span>
            <Search className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[300px] p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput 
              placeholder="Buscar usuário..." 
              value={search}
              onValueChange={setSearch}
            />
            <CommandList>
              <CommandEmpty>
                {loading ? "Buscando..." : "Nenhum usuário encontrado."}
              </CommandEmpty>
              <CommandGroup>
                {users.map((user) => (
                  <CommandItem
                    key={user.id}
                    value={user.id}
                    onSelect={() => {
                      onChange({ id: user.id, name: user.full_name || user.username || user.email || 'Usuário' });
                      setOpen(false);
                    }}
                  >
                    <CheckCircle2
                      className={`mr-2 h-4 w-4 ${
                        value?.id === user.id ? "opacity-100" : "opacity-0"
                      }`}
                    />
                    <div className="flex flex-col">
                      <span>{user.full_name || user.username}</span>
                      <span className="text-xs text-muted-foreground">{user.email}</span>
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {value && (
        <Button variant="ghost" size="icon" onClick={onClear} title="Remover vínculo" className="shrink-0">
          <X className="w-4 h-4 text-gray-500" />
        </Button>
      )}
    </div>
  );
}

export function EventReferralsTab({ eventSlug }: { eventSlug: string }) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [referrals, setReferrals] = useState<EventReferral[]>([]);
  const [summary, setSummary] = useState({ links: 0, activeLinks: 0, visits: 0, registrations: 0 });
  const [error, setError] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingLink, setEditingLink] = useState<EventReferral | null>(null);
  
  // Form State
  const [code, setCode] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<"representative" | "ambassador">("representative");
  const [owner, setOwner] = useState<{ id: string; name: string } | null>(null);
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchEventReferrals(eventSlug);
      setReferrals(res.referrals);
      setSummary(res.summary);
    } catch (err: any) {
      setError(err.message || "Erro ao carregar links rastreáveis.");
    } finally {
      setLoading(false);
    }
  }, [eventSlug]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleOpenCreate = () => {
    setEditingLink(null);
    setCode("");
    setDisplayName("");
    setRole("representative");
    setOwner(null);
    setActive(true);
    setDialogOpen(true);
  };

  const handleOpenEdit = (referral: EventReferral) => {
    setEditingLink(referral);
    setCode(referral.code);
    setDisplayName(referral.display_name);
    setRole(referral.role);
    setOwner(referral.owner ? { 
      id: referral.owner.id, 
      name: referral.owner.full_name || referral.owner.username || 'Usuário' 
    } : null);
    setActive(referral.active);
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!code || !displayName) {
      toast({ title: "Preencha os campos obrigatórios", variant: "destructive" });
      return;
    }
    
    setSaving(true);
    try {
      if (editingLink) {
        await updateEventReferral(editingLink.id, {
          code,
          displayName,
          role,
          ownerUserId: owner?.id || null,
          active
        });
        toast({ title: "Link atualizado com sucesso!" });
      } else {
        await createEventReferral({
          eventSlug,
          code,
          displayName,
          role,
          ownerUserId: owner?.id || null
        });
        toast({ title: "Link criado com sucesso!" });
      }
      setDialogOpen(false);
      loadData();
    } catch (err: any) {
      toast({ 
        title: "Erro ao salvar", 
        description: err.message || "Ocorreu um erro inesperado.",
        variant: "destructive" 
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (referral: EventReferral, newActive: boolean) => {
    try {
      await updateEventReferral(referral.id, { active: newActive });
      setReferrals(prev => prev.map(r => r.id === referral.id ? { ...r, active: newActive } : r));
      toast({ title: newActive ? "Link ativado" : "Link desativado" });
    } catch (err: any) {
      toast({ 
        title: "Erro ao atualizar status", 
        description: err.message,
        variant: "destructive" 
      });
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: "Link copiado para a área de transferência!" });
  };


  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Total de Links" value={summary.links} icon={<LinkIcon />} color="navy" />
        <StatCard title="Links Ativos" value={summary.activeLinks} icon={<CheckCircle2 />} color="gray" />
        <StatCard title="Visitas" value={summary.visits} icon={<MousePointerClick />} color="gray" />
        <StatCard title="Inscrições Geradas" value={summary.registrations} icon={<Users />} color="gold" />
      </div>

      {/* Header & Actions */}
      <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm flex flex-col md:flex-row gap-4 items-center justify-between">
        <div>
          <h2 className="text-lg font-black text-[#0d1b2a]">Gerenciamento de Links</h2>
          <p className="text-sm text-gray-500">Fechamentos são novas assinaturas com primeiro pagamento confirmado. Renovações e estornos são separados; valores após desconto e antes de taxas Stripe.</p>
          <p className="mt-1 text-xs text-gray-500">Rastreamento a partir desta implantação, sem estimar vendas anteriores. Estornos não apagam o fechamento histórico. Cancelamento sem reembolso não apaga valores já pagos.</p>
          <p className="mt-1 text-xs text-gray-500">Visitas e conversão de inscrição continuam referentes aos links da landing de cadastro. O link de vendas identifica o fechamento, inclusive sem inscrição no evento.</p>
        </div>
        <div className="flex items-center gap-3 w-full md:w-auto">
          <Button variant="outline" onClick={loadData} disabled={loading} className="w-full md:w-auto">
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
          <Button onClick={handleOpenCreate} className="bg-[#0d1b2a] hover:bg-[#1a2e45] text-white w-full md:w-auto">
            <Plus className="w-4 h-4 mr-2" />
            Novo Link
          </Button>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl flex items-start gap-3">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-bold text-sm">Falha ao carregar links</h3>
            <p className="text-sm mt-1 text-red-600">{error}</p>
            <button onClick={loadData} className="mt-3 text-sm font-bold underline hover:text-red-800">
              Tentar novamente
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      {loading && !referrals.length ? (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-12 flex flex-col items-center justify-center text-gray-400">
          <RefreshCw className="w-8 h-8 animate-spin text-[#c9a84c] mb-4" />
          <p className="font-medium">Carregando links...</p>
        </div>
      ) : !error && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200 text-xs font-bold text-gray-500 uppercase tracking-wider">
                  <th className="px-6 py-4">Representante / Embaixador</th>
                  <th className="px-6 py-4">Link (Código)</th>
                  <th className="px-6 py-4">Usuário IBHub</th>
                  <th className="px-6 py-4 text-center">Visitas</th>
                  <th className="px-6 py-4 text-center">Inscrições</th>
                  <th className="px-6 py-4 text-center">Conversão</th>
                  <th className="px-6 py-4 text-center">Status</th>
                  <th className="px-6 py-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {referrals.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-12 text-center text-gray-400 font-medium">
                      Nenhum link rastreável criado ainda.
                    </td>
                  </tr>
                ) : (
                  referrals.map(ref => (
                    <tr key={ref.id} className="hover:bg-gray-50/50 transition-colors group">
                      <td className="px-6 py-4">
                        <div className="font-bold text-[#0d1b2a]">{ref.display_name}</div>
                        <div className="text-xs font-medium text-gray-500 mt-0.5 uppercase tracking-wider">
                          {ref.role === 'ambassador' ? 'Embaixador' : 'Representante'}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-mono text-[#0d1b2a] bg-gray-100 px-2 py-1 rounded">
                            {ref.code}
                          </span>
                          <button 
                            onClick={() => copyToClipboard(ref.url)}
                            className="p-1.5 text-gray-400 hover:text-[#c9a84c] rounded-md hover:bg-amber-50 transition-colors"
                            title="Copiar URL"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                        </div>
                        {ref.salesUrl && <button onClick={() => copyToClipboard(ref.salesUrl!)}
                          className="mt-2 text-xs font-semibold text-blue-700 underline">Copiar link de vendas</button>}
                        {({ jeanstelmach: "JEAN50", bruno: "BRUNO50", prowine: "PROWINE50", karinekds: "KARINE50", absrs: "ABSRS50" } as Record<string, string>)[ref.code] && <div className="mt-1 text-xs text-gray-500">
                          Cupom: {({ jeanstelmach: "JEAN50", bruno: "BRUNO50", prowine: "PROWINE50", karinekds: "KARINE50", absrs: "ABSRS50" } as Record<string, string>)[ref.code]}
                        </div>}
                      </td>
                      <td className="px-6 py-4">
                        {ref.owner ? (
                          <div className="text-sm text-gray-700 font-medium truncate max-w-[200px]">
                            {ref.owner.full_name || ref.owner.username}
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400 italic">Não vinculado</span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-center font-medium text-gray-700">
                        {ref.visits}
                      </td>
                      <td className="px-6 py-4 text-center font-medium text-[#0d1b2a]">
                        {ref.registrations}
                        {ref.sales && <div className="mt-2 min-w-44 text-left text-xs font-normal text-gray-600">
                          <strong className="text-[#0d1b2a]">{ref.sales.closings} fechamento(s)</strong>
                          <div>{ref.sales.monthly} mensal · {ref.sales.annual} anual</div>
                          <div>Primeiros pagamentos: {(ref.sales.initialPaidCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</div>
                          <div>{ref.sales.renewals} renovação(ões): {(ref.sales.renewalPaidCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</div>
                          <div>Estornos: {(ref.sales.refundedCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</div>
                          <div>Líquido de estornos: {(ref.sales.netCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</div>
                        </div>}
                      </td>
                      <td className="px-6 py-4 text-center">
                        <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-bold ${
                          ref.conversionRate > 10 ? 'bg-green-50 text-green-700 border border-green-200' :
                          ref.conversionRate > 0 ? 'bg-blue-50 text-blue-700 border border-blue-200' :
                          'bg-gray-100 text-gray-500 border border-gray-200'
                        }`}>
                          {formatReferralConversionRate(ref.conversionRate)}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-center">
                        <Switch 
                          checked={ref.active} 
                          onCheckedChange={(c) => handleToggleActive(ref, c)}
                        />
                      </td>
                      <td className="px-6 py-4 text-right">
                        <Button variant="ghost" size="icon" onClick={() => handleOpenEdit(ref)}>
                          <Edit className="w-4 h-4 text-gray-500" />
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>{editingLink ? "Editar Link" : "Novo Link de Indicação"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="displayName">Nome de Exibição</Label>
              <Input 
                id="displayName" 
                value={displayName} 
                onChange={(e) => setDisplayName(e.target.value)} 
                placeholder="Ex: João Silva" 
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="code">Código do Link</Label>
              <Input 
                id="code" 
                value={code} 
                onChange={(e) => setCode(e.target.value)} 
                placeholder="Ex: joaosilva" 
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">Será usado na URL: ?ref=codigo</p>
            </div>
            <div className="grid gap-2">
              <Label>Papel (Role)</Label>
              <Select value={role} onValueChange={(v: "representative"|"ambassador") => setRole(v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="representative">Representante</SelectItem>
                  <SelectItem value="ambassador">Embaixador</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>Vincular Usuário (Opcional)</Label>
              <UserCombobox value={owner} onChange={setOwner} onClear={() => setOwner(null)} />
              <p className="text-xs text-muted-foreground">Se vinculado, o usuário poderá ver seus resultados no app.</p>
            </div>
            {editingLink && (
              <div className="flex items-center justify-between pt-2">
                <Label>Link Ativo</Label>
                <Switch checked={active} onCheckedChange={setActive} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>Cancelar</Button>
            <Button onClick={handleSave} disabled={saving} className="bg-[#0d1b2a] text-white hover:bg-[#1a2e45]">
              {saving ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : null}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
