"use client";

import { useState, useEffect } from "react";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Settings, Building, Key, Bell, Shield, Cloud, CreditCard, Plug, Database, Smartphone, AlertTriangle } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState("company");
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const { user } = useAuth();
  const isAdminOrOwner = user?.role === 'ADMIN' || user?.role === 'OWNER';

  // State for Settings
  const [companyData, setCompanyData] = useState({
    name: "",
    nip: "",
    city: "",
    street: "",
    postalCode: "",
    country: "Polska",
    email: "",
    phone: ""
  });

  const [apiKeys, setApiKeys] = useState({
    infakt: "",
    infaktVatRate: "auto",
    infaktVatExemptionReason: "1",
    infaktFlatRate: "auto",
    vincarioApiKey: "",
    vincarioApiSecret: "",
    gusApiKey: "",
    twilioAccountSid: "",
    twilioAuthToken: "",
    twilioPhoneNumber: "",
    resendApiKey: "",
  });

  type IntegrationStatusItem = {
    connected: boolean;
    source: 'db' | 'env' | 'none';
  };

  const [integrationStatus, setIntegrationStatus] = useState<{
    infakt: IntegrationStatusItem;
    vincario: IntegrationStatusItem;
    gus: IntegrationStatusItem;
    twilio: IntegrationStatusItem;
    resend: IntegrationStatusItem;
  }>({
    infakt: { connected: false, source: 'none' },
    vincario: { connected: false, source: 'none' },
    gus: { connected: false, source: 'none' },
    twilio: { connected: false, source: 'none' },
    resend: { connected: false, source: 'none' },
  });

  const fetchIntegrationStatus = async () => {
    try {
      const statusRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL || '/api'}/settings/integrations-status`);
      if (statusRes.ok) {
        const statusData = await statusRes.json();
        setIntegrationStatus(statusData);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const [response] = await Promise.all([
          fetch(`${process.env.NEXT_PUBLIC_API_URL || '/api'}/settings`),
          fetchIntegrationStatus(),
        ]);
        if (response.ok) {
          const data = await response.json();
          setCompanyData({
            name: data.companyName || "",
            nip: data.companyNip || "",
            city: data.companyCity || "",
            street: data.companyStreet || "",
            postalCode: data.companyPostalCode || "",
            country: data.companyCountry || "Polska",
            email: data.companyEmail || "",
            phone: data.companyPhone || ""
          });
          setApiKeys({
            infakt: data.infaktApiKey || "",
            infaktVatRate: data.infaktVatRate || "auto",
            infaktVatExemptionReason: data.infaktVatExemptionReason || "1",
            infaktFlatRate: data.infaktFlatRate || "auto",
            vincarioApiKey: data.vincarioApiKey || "",
            vincarioApiSecret: data.vincarioApiSecret || "",
            gusApiKey: data.gusApiKey || "",
            twilioAccountSid: data.twilioAccountSid || "",
            twilioAuthToken: data.twilioAuthToken || "",
            twilioPhoneNumber: data.twilioPhoneNumber || "",
            resendApiKey: data.resendApiKey || "",
          });
        }
      } catch (e) {
        toast.error("Nie udało się pobrać ustawień");
      } finally {
        setIsLoading(false);
      }
    };
    fetchSettings();
  }, []);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || '/api'}/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: companyData.name,
          companyNip: companyData.nip,
          companyCity: companyData.city,
          companyStreet: companyData.street,
          companyPostalCode: companyData.postalCode,
          companyCountry: companyData.country,
          companyEmail: companyData.email,
          companyPhone: companyData.phone,
          infaktApiKey: apiKeys.infakt,
          infaktVatRate: apiKeys.infaktVatRate,
          infaktVatExemptionReason: apiKeys.infaktVatExemptionReason,
          infaktFlatRate: apiKeys.infaktFlatRate,
          vincarioApiKey: apiKeys.vincarioApiKey,
          vincarioApiSecret: apiKeys.vincarioApiSecret,
          gusApiKey: apiKeys.gusApiKey,
          twilioAccountSid: apiKeys.twilioAccountSid,
          twilioAuthToken: apiKeys.twilioAuthToken,
          twilioPhoneNumber: apiKeys.twilioPhoneNumber,
          resendApiKey: apiKeys.resendApiKey,
        })
      });

      if (response.ok) {
        await fetchIntegrationStatus();
        toast.success("Ustawienia zostały zapisane.");
      } else {
        toast.error("Błąd podczas zapisywania ustawień");
      }
    } catch (e) {
      toast.error("Błąd połączenia");
    } finally {
      setIsSaving(false);
    }
  };

  if (!isAdminOrOwner) {
    return (
      <div className="p-4 relative z-10 flex items-center justify-center">
        <GlassCard className="flex flex-col items-center justify-center p-12 text-center max-w-md border-red-500/20">
          <AlertTriangle className="w-16 h-16 text-red-400 mb-4" />
          <h3 className="text-xl font-bold text-zinc-100">Brak Uprawnień</h3>
          <p className="text-zinc-400 mt-2">Dostęp do ustawień systemu posiada wyłącznie Właściciel oraz Administrator.</p>
        </GlassCard>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 sm:gap-8 p-1 sm:p-2 md:p-4 max-w-6xl mx-auto w-full animate-in fade-in slide-in-from-bottom-8 duration-700">
      
      {/* Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-cyan-400 to-blue-600">
            Ustawienia Systemu
          </h1>
          <p className="text-zinc-400 mt-2 text-base sm:text-lg">Zarządzaj profilem firmy, integracjami i preferencjami aplikacji.</p>
        </div>
        <Button 
          onClick={handleSave} 
          disabled={isSaving}
          className="bg-cyan-600 hover:bg-cyan-500 text-white font-medium shadow-lg shadow-cyan-500/25 transition-all duration-300 rounded-full px-8 h-11"
        >
          {isSaving ? "Zapisywanie..." : "Zapisz zmiany"}
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 sm:gap-8 mt-2 sm:mt-4">
        
        {/* Sidebar Navigation */}
        <div className="lg:col-span-1 grid grid-cols-2 lg:flex lg:flex-col gap-2">
          <button 
            onClick={() => setActiveTab("company")}
            className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${
              activeTab === "company" 
                ? "bg-cyan-500/10 text-cyan-400 border border-cyan-500/20" 
                : "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200 border border-transparent"
            }`}
          >
            <Building className="h-5 w-5" />
            <span className="font-medium">Profil Firmy</span>
          </button>
          
          <button 
            onClick={() => setActiveTab("integrations")}
            className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${
              activeTab === "integrations" 
                ? "bg-purple-500/10 text-purple-400 border border-purple-500/20" 
                : "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200 border border-transparent"
            }`}
          >
            <Plug className="h-5 w-5" />
            <span className="font-medium">Integracje (API)</span>
          </button>
          
          <button 
            onClick={() => setActiveTab("notifications")}
            className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${
              activeTab === "notifications" 
                ? "bg-amber-500/10 text-amber-400 border border-amber-500/20" 
                : "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200 border border-transparent"
            }`}
          >
            <Bell className="h-5 w-5" />
            <span className="font-medium">Powiadomienia</span>
          </button>

          <button 
            onClick={() => setActiveTab("security")}
            className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${
              activeTab === "security" 
                ? "bg-green-500/10 text-green-400 border border-green-500/20" 
                : "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200 border border-transparent"
            }`}
          >
            <Shield className="h-5 w-5" />
            <span className="font-medium">Bezpieczeństwo</span>
          </button>
        </div>

        {/* Content Area */}
        <div className="lg:col-span-3">
          
          {/* Company Profile Tab */}
          {activeTab === "company" && (
            <GlassCard className="flex flex-col gap-6 animate-in fade-in slide-in-from-right-4 duration-500">
              <div className="flex items-center gap-3 border-b border-zinc-800 pb-4">
                <div className="p-2.5 rounded-lg bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                  <Building className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-zinc-100">Dane Warsztatu</h2>
                  <p className="text-sm text-zinc-500">Informacje widoczne na dokumentach i w komunikacji z klientem.</p>
                </div>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-2">
                <div className="grid gap-2">
                  <Label htmlFor="companyName" className="text-zinc-300">Nazwa firmy</Label>
                  <Input 
                    id="companyName" 
                    value={companyData.name} 
                    onChange={e => setCompanyData({...companyData, name: e.target.value})} 
                    className="bg-zinc-900 border-zinc-800 focus-visible:ring-cyan-500" 
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="companyNip" className="text-zinc-300">NIP</Label>
                  <Input 
                    id="companyNip" 
                    value={companyData.nip} 
                    onChange={e => setCompanyData({...companyData, nip: e.target.value})} 
                    className="bg-zinc-900 border-zinc-800 focus-visible:ring-cyan-500 font-mono" 
                  />
                </div>
                <div className="grid gap-2 md:col-span-2">
                  <Label htmlFor="companyStreet" className="text-zinc-300">Adres (Ulica i numer)</Label>
                  <Input 
                    id="companyStreet" 
                    value={companyData.street} 
                    onChange={e => setCompanyData({...companyData, street: e.target.value})} 
                    className="bg-zinc-900 border-zinc-800 focus-visible:ring-cyan-500" 
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="companyPostalCode" className="text-zinc-300">Kod pocztowy</Label>
                  <Input 
                    id="companyPostalCode" 
                    value={companyData.postalCode} 
                    onChange={e => setCompanyData({...companyData, postalCode: e.target.value})} 
                    className="bg-zinc-900 border-zinc-800 focus-visible:ring-cyan-500" 
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="companyCity" className="text-zinc-300">Miejscowość</Label>
                  <Input 
                    id="companyCity" 
                    value={companyData.city} 
                    onChange={e => setCompanyData({...companyData, city: e.target.value})} 
                    className="bg-zinc-900 border-zinc-800 focus-visible:ring-cyan-500" 
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="companyCountry" className="text-zinc-300">Kraj</Label>
                  <Input 
                    id="companyCountry" 
                    value={companyData.country} 
                    disabled
                    className="bg-zinc-900/50 border-zinc-800 text-zinc-500 cursor-not-allowed" 
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="companyEmail" className="text-zinc-300">Adres e-mail</Label>
                  <Input 
                    id="companyEmail" 
                    type="email"
                    value={companyData.email} 
                    onChange={e => setCompanyData({...companyData, email: e.target.value})} 
                    className="bg-zinc-900 border-zinc-800 focus-visible:ring-cyan-500" 
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="companyPhone" className="text-zinc-300">Telefon kontaktowy</Label>
                  <Input 
                    id="companyPhone" 
                    value={companyData.phone} 
                    onChange={e => setCompanyData({...companyData, phone: e.target.value})} 
                    className="bg-zinc-900 border-zinc-800 focus-visible:ring-cyan-500" 
                  />
                </div>
              </div>
            </GlassCard>
          )}

          {/* Integrations Tab */}
          {activeTab === "integrations" && (
            <GlassCard className="flex flex-col gap-6 animate-in fade-in slide-in-from-right-4 duration-500">
              <div className="flex items-center gap-3 border-b border-zinc-800 pb-4">
                <div className="p-2.5 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20">
                  <Key className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-zinc-100">Klucze API i Zewnętrzne Usługi</h2>
                  <p className="text-sm text-zinc-500">Zarządzaj połączeniami z usługami zewnętrznymi.</p>
                </div>
              </div>

              <div className="flex flex-col gap-6 mt-2">
                {/* inFakt */}
                <div className="p-5 rounded-xl bg-zinc-900/50 border border-zinc-800 flex flex-col gap-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="bg-blue-500/20 p-2 rounded-lg text-blue-400"><CreditCard className="w-5 h-5" /></div>
                      <div>
                        <h3 className="font-bold text-zinc-200">System Księgowy inFakt</h3>
                        <p className="text-xs text-zinc-500">Automatyczne wystawianie faktur dla klientów.</p>
                      </div>
                    </div>
                    {integrationStatus.infakt.connected ? (
                      <div className="px-3 py-1 bg-green-500/10 text-green-400 border border-green-500/20 rounded-full text-xs font-medium">
                        {integrationStatus.infakt.source === 'env' ? 'Połączono (.env)' : 'Połączono'}
                      </div>
                    ) : (
                      <div className="px-3 py-1 bg-red-500/10 text-red-400 border border-red-500/20 rounded-full text-xs font-medium">
                        Niepodłączono
                      </div>
                    )}
                  </div>
                  <div className="grid gap-2">
                    <Label className="text-zinc-400 text-xs uppercase tracking-wider">Klucz API</Label>
                    <Input 
                      type="password" 
                      value={apiKeys.infakt} 
                      onChange={e => setApiKeys({...apiKeys, infakt: e.target.value})} 
                      placeholder={integrationStatus.infakt.source === 'env' ? 'Skonfigurowano w .env (wpisz tutaj, aby nadpisać)' : 'Wpisz klucz API inFakt'}
                      className="bg-zinc-950 border-zinc-800 text-zinc-400 focus-visible:ring-purple-500 font-mono" 
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    <div className="grid gap-2">
                      <Label className="text-zinc-400 text-xs uppercase tracking-wider">Stawka VAT na fakturach krajowych</Label>
                      <select
                        value={apiKeys.infaktVatRate}
                        onChange={e => setApiKeys({...apiKeys, infaktVatRate: e.target.value})}
                        className="flex h-10 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-sm text-zinc-200 focus:outline-none focus:ring-2 focus:ring-purple-500"
                      >
                        <option value="auto">Automatyczna (wykryj z konta inFakt: VAT / zw)</option>
                        <option value="23">23% (czynny podatnik VAT)</option>
                        <option value="8">8%</option>
                        <option value="5">5%</option>
                        <option value="0">0%</option>
                        <option value="zw">zw — Zwolniony z VAT (art. 113 ust. 1 i 9)</option>
                      </select>
                    </div>
                    <div className="grid gap-2">
                      <Label className="text-zinc-400 text-xs uppercase tracking-wider">Stawka ryczałtu ewidencjonowanego</Label>
                      <select
                        value={apiKeys.infaktFlatRate}
                        onChange={e => setApiKeys({...apiKeys, infaktFlatRate: e.target.value})}
                        className="flex h-10 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-sm text-zinc-200 focus:outline-none focus:ring-2 focus:ring-purple-500"
                      >
                        <option value="auto">Automatyczna (wykryj z ostatnich faktur inFakt)</option>
                        <option value="none">Brak (skala podatkowa / liniowy / CIT)</option>
                        <option value="8.5">8,5% (usługi serwisowe / naprawa pojazdów)</option>
                        <option value="3">3% (działalność handlowa)</option>
                        <option value="5.5">5,5% (działalność wytwórcza / budowlana)</option>
                        <option value="12">12%</option>
                        <option value="14">14%</option>
                        <option value="15">15%</option>
                        <option value="17">17%</option>
                      </select>
                    </div>
                    {(apiKeys.infaktVatRate === "zw" || apiKeys.infaktVatRate === "auto") && (
                      <div className="grid gap-2 md:col-span-2">
                        <Label className="text-zinc-400 text-xs uppercase tracking-wider">Podstawa zwolnienia z VAT (gdy używana stawka „zw”)</Label>
                        <select
                          value={apiKeys.infaktVatExemptionReason}
                          onChange={e => setApiKeys({...apiKeys, infaktVatExemptionReason: e.target.value})}
                          className="flex h-10 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-sm text-zinc-200 focus:outline-none focus:ring-2 focus:ring-purple-500"
                        >
                          <option value="1">Zwolnienie podmiotowe — art. 113 ust. 1 i 9 ustawy o VAT (domyślne)</option>
                          <option value="35">Zarządzanie nieruchomościami — par. 3 ust. 1 pkt 3 rozporządzenia MF</option>
                          <option value="3283">Usługi finansowe — art. 43 ust. 1 pkt 41 ustawy o VAT</option>
                        </select>
                      </div>
                    )}
                  </div>
                </div>

                {/* Vincario */}
                <div className="p-5 rounded-xl bg-zinc-900/50 border border-zinc-800 flex flex-col gap-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="bg-cyan-500/20 p-2 rounded-lg text-cyan-400"><Database className="w-5 h-5" /></div>
                      <div>
                        <h3 className="font-bold text-zinc-200">Dekoder VIN (Vincario API 3.2)</h3>
                        <p className="text-xs text-zinc-500">Pobieranie danych pojazdu z api.vincario.com/3.2 (Bearer Token lub opcjonalnie klucz + sekret SHA-1).</p>
                      </div>
                    </div>
                    {integrationStatus.vincario.connected ? (
                      <div className="px-3 py-1 bg-green-500/10 text-green-400 border border-green-500/20 rounded-full text-xs font-medium">
                        {integrationStatus.vincario.source === 'env' ? 'Połączono (.env)' : 'Połączono'}
                      </div>
                    ) : (
                      <div className="px-3 py-1 bg-red-500/10 text-red-400 border border-red-500/20 rounded-full text-xs font-medium">
                        Niepodłączono
                      </div>
                    )}
                  </div>
                  <div className="grid gap-4">
                    <div className="grid gap-2">
                      <Label className="text-zinc-400 text-xs uppercase tracking-wider">API Key (Bearer Token)</Label>
                      <Input 
                        type="password" 
                        value={apiKeys.vincarioApiKey} 
                        onChange={e => setApiKeys({...apiKeys, vincarioApiKey: e.target.value})} 
                        placeholder={integrationStatus.vincario.source === 'env' ? 'Skonfigurowano w .env (wpisz tutaj, aby nadpisać)' : 'Wpisz klucz API Vincario 3.2'}
                        className="bg-zinc-950 border-zinc-800 text-zinc-400 focus-visible:ring-purple-500 font-mono" 
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label className="text-zinc-400 text-xs uppercase tracking-wider">API Secret (opcjonalny — tylko tryb SHA-1)</Label>
                      <Input 
                        type="password" 
                        value={apiKeys.vincarioApiSecret} 
                        onChange={e => setApiKeys({...apiKeys, vincarioApiSecret: e.target.value})} 
                        className="bg-zinc-950 border-zinc-800 text-zinc-400 focus-visible:ring-purple-500 font-mono" 
                      />
                    </div>
                  </div>
                </div>

                {/* GUS BIR1 */}
                <div className="p-5 rounded-xl bg-zinc-900/50 border border-zinc-800 flex flex-col gap-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="bg-emerald-500/20 p-2 rounded-lg text-emerald-400"><Building className="w-5 h-5" /></div>
                      <div>
                        <h3 className="font-bold text-zinc-200">Baza Firm GUS (BIR1 REGON)</h3>
                        <p className="text-xs text-zinc-500">Pobieranie firm po NIP (w tym JDG bez VAT). Bez klucza działa zapasowo MF Biała Lista + KRS + VIES.</p>
                      </div>
                    </div>
                    {integrationStatus.gus.connected ? (
                      <div className="px-3 py-1 bg-green-500/10 text-green-400 border border-green-500/20 rounded-full text-xs font-medium">
                        {integrationStatus.gus.source === 'env' ? 'Połączono (.env)' : 'Połączono'}
                      </div>
                    ) : (
                      <div className="px-3 py-1 bg-red-500/10 text-red-400 border border-red-500/20 rounded-full text-xs font-medium">
                        Niepodłączono
                      </div>
                    )}
                  </div>
                  <div className="grid gap-2">
                    <Label className="text-zinc-400 text-xs uppercase tracking-wider">Klucz API GUS (BIR1)</Label>
                    <Input 
                      type="password" 
                      value={apiKeys.gusApiKey} 
                      onChange={e => setApiKeys({...apiKeys, gusApiKey: e.target.value})} 
                      placeholder={integrationStatus.gus.source === 'env' ? 'Skonfigurowano w .env (wpisz tutaj, aby nadpisać)' : 'Wpisz klucz API z GUS (opcjonalny)'}
                      className="bg-zinc-950 border-zinc-800 text-zinc-400 focus-visible:ring-purple-500 font-mono" 
                    />
                  </div>
                </div>

                {/* Twilio */}
                <div className="p-5 rounded-xl bg-zinc-900/50 border border-zinc-800 flex flex-col gap-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="bg-amber-500/20 p-2 rounded-lg text-amber-400"><Smartphone className="w-5 h-5" /></div>
                      <div>
                        <h3 className="font-bold text-zinc-200">Bramka SMS (Twilio)</h3>
                        <p className="text-xs text-zinc-500">Powiadomienia SMS o statusie zlecenia.</p>
                      </div>
                    </div>
                    {integrationStatus.twilio.connected ? (
                      <div className="px-3 py-1 bg-green-500/10 text-green-400 border border-green-500/20 rounded-full text-xs font-medium">
                        {integrationStatus.twilio.source === 'env' ? 'Połączono (.env)' : 'Połączono'}
                      </div>
                    ) : (
                      <div className="px-3 py-1 bg-red-500/10 text-red-400 border border-red-500/20 rounded-full text-xs font-medium">
                        Niepodłączono
                      </div>
                    )}
                  </div>
                  <div className="grid gap-4">
                    <div className="grid gap-2">
                      <Label className="text-zinc-400 text-xs uppercase tracking-wider">Account SID</Label>
                      <Input 
                        type="password" 
                        value={apiKeys.twilioAccountSid} 
                        onChange={e => setApiKeys({...apiKeys, twilioAccountSid: e.target.value})} 
                        placeholder={integrationStatus.twilio.source === 'env' ? 'Skonfigurowano w .env' : 'Wpisz Twilio Account SID'}
                        className="bg-zinc-950 border-zinc-800 text-zinc-400 focus-visible:ring-purple-500 font-mono" 
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label className="text-zinc-400 text-xs uppercase tracking-wider">Auth Token</Label>
                      <Input 
                        type="password" 
                        value={apiKeys.twilioAuthToken} 
                        onChange={e => setApiKeys({...apiKeys, twilioAuthToken: e.target.value})} 
                        placeholder={integrationStatus.twilio.source === 'env' ? 'Skonfigurowano w .env' : 'Wpisz Twilio Auth Token'}
                        className="bg-zinc-950 border-zinc-800 text-zinc-400 focus-visible:ring-purple-500 font-mono" 
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label className="text-zinc-400 text-xs uppercase tracking-wider">Phone Number</Label>
                      <Input 
                        value={apiKeys.twilioPhoneNumber} 
                        onChange={e => setApiKeys({...apiKeys, twilioPhoneNumber: e.target.value})} 
                        className="bg-zinc-950 border-zinc-800 text-zinc-400 focus-visible:ring-purple-500 font-mono" 
                        placeholder={integrationStatus.twilio.source === 'env' ? 'Skonfigurowano w .env' : '+48...'}
                      />
                    </div>
                  </div>
                </div>

                {/* Resend */}
                <div className="p-5 rounded-xl bg-zinc-900/50 border border-zinc-800 flex flex-col gap-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="bg-red-500/20 p-2 rounded-lg text-red-400"><Smartphone className="w-5 h-5" /></div>
                      <div>
                        <h3 className="font-bold text-zinc-200">Wysyłka Email (Resend)</h3>
                        <p className="text-xs text-zinc-500">Powiadomienia i kopie faktur na email klienta.</p>
                      </div>
                    </div>
                    {integrationStatus.resend.connected ? (
                      <div className="px-3 py-1 bg-green-500/10 text-green-400 border border-green-500/20 rounded-full text-xs font-medium">
                        {integrationStatus.resend.source === 'env' ? 'Połączono (.env)' : 'Połączono'}
                      </div>
                    ) : (
                      <div className="px-3 py-1 bg-red-500/10 text-red-400 border border-red-500/20 rounded-full text-xs font-medium">
                        Niepodłączono
                      </div>
                    )}
                  </div>
                  <div className="grid gap-4">
                    <div className="grid gap-2">
                      <Label className="text-zinc-400 text-xs uppercase tracking-wider">API Key</Label>
                      <Input 
                        type="password" 
                        value={apiKeys.resendApiKey} 
                        onChange={e => setApiKeys({...apiKeys, resendApiKey: e.target.value})} 
                        placeholder={integrationStatus.resend.source === 'env' ? 'Skonfigurowano w .env (wpisz tutaj, aby nadpisać)' : 'Wpisz klucz API Resend'}
                        className="bg-zinc-950 border-zinc-800 text-zinc-400 focus-visible:ring-purple-500 font-mono" 
                      />
                    </div>
                  </div>
                </div>

              </div>
            </GlassCard>
          )}

          {/* Notifications Tab */}
          {activeTab === "notifications" && (
            <GlassCard className="flex flex-col gap-6 animate-in fade-in slide-in-from-right-4 duration-500">
              <div className="flex items-center gap-3 border-b border-zinc-800 pb-4">
                <div className="p-2.5 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  <Bell className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-zinc-100">Preferencje Powiadomień</h2>
                  <p className="text-sm text-zinc-500">Zarządzaj w jaki sposób system kontaktuje się z klientami.</p>
                </div>
              </div>
              
              <div className="flex flex-col gap-4 mt-2">
                <div className="flex items-center justify-between gap-3 p-4 rounded-xl border border-zinc-800 bg-zinc-900/30">
                  <div>
                    <h4 className="font-medium text-zinc-200">Automatyczne SMSy o zmianie statusu</h4>
                    <p className="text-sm text-zinc-500">Wysyłaj SMS, gdy zlecenie zmieni status na &quot;Zakończone&quot;.</p>
                  </div>
                  <div className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-cyan-500">
                    <span className="translate-x-6 inline-block h-4 w-4 rounded-full bg-white transition" />
                  </div>
                </div>
                
                <div className="flex items-center justify-between gap-3 p-4 rounded-xl border border-zinc-800 bg-zinc-900/30">
                  <div>
                    <h4 className="font-medium text-zinc-200">Kopia faktur na e-mail klienta</h4>
                    <p className="text-sm text-zinc-500">System wyśle kopię PDF faktury na e-mail klienta.</p>
                  </div>
                  <div className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-cyan-500">
                    <span className="translate-x-6 inline-block h-4 w-4 rounded-full bg-white transition" />
                  </div>
                </div>
                
                <div className="flex items-center justify-between gap-3 p-4 rounded-xl border border-zinc-800 bg-zinc-900/30 opacity-50">
                  <div>
                    <h4 className="font-medium text-zinc-200">Powiadomienia o przeglądach</h4>
                    <p className="text-sm text-zinc-500">Przypomnienia o zbliżających się przeglądach (wkrótce).</p>
                  </div>
                  <div className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-zinc-700">
                    <span className="translate-x-1 inline-block h-4 w-4 rounded-full bg-zinc-400 transition" />
                  </div>
                </div>
              </div>
            </GlassCard>
          )}

          {/* Security Tab */}
          {activeTab === "security" && (
            <GlassCard className="flex flex-col gap-6 animate-in fade-in slide-in-from-right-4 duration-500">
              <div className="flex items-center gap-3 border-b border-zinc-800 pb-4">
                <div className="p-2.5 rounded-lg bg-green-500/10 text-green-400 border border-green-500/20">
                  <Shield className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-zinc-100">Konto i Bezpieczeństwo</h2>
                  <p className="text-sm text-zinc-500">Zmiana hasła i kopie zapasowe danych.</p>
                </div>
              </div>
              
              <div className="flex flex-col gap-6 mt-2">
                <div className="grid gap-2">
                  <Label className="text-zinc-300">Stare hasło</Label>
                  <Input type="password" placeholder="••••••••" className="bg-zinc-900 border-zinc-800" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="grid gap-2">
                    <Label className="text-zinc-300">Nowe hasło</Label>
                    <Input type="password" placeholder="••••••••" className="bg-zinc-900 border-zinc-800" />
                  </div>
                  <div className="grid gap-2">
                    <Label className="text-zinc-300">Powtórz nowe hasło</Label>
                    <Input type="password" placeholder="••••••••" className="bg-zinc-900 border-zinc-800" />
                  </div>
                </div>
                <div>
                  <Button variant="outline" className="border-zinc-700 text-zinc-300 hover:bg-zinc-800 hover:text-white mt-2">Zmień hasło</Button>
                </div>

                <div className="border-t border-zinc-800 pt-6 mt-2">
                  <h3 className="font-bold text-zinc-200 mb-4">Kopie Zapasowe (Baza Danych)</h3>
                  <div className="p-4 rounded-xl border border-zinc-800 bg-zinc-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <Cloud className="w-8 h-8 text-cyan-500" />
                      <div>
                        <div className="font-medium text-zinc-200">Kopia lokalna SQL</div>
                        <div className="text-xs text-zinc-500">Ostatnia kopia: Dzisiaj, 03:00 AM</div>
                      </div>
                    </div>
                    <Button variant="outline" className="bg-zinc-800 border-zinc-700 hover:bg-zinc-700">Pobierz kopię</Button>
                  </div>
                </div>
              </div>
            </GlassCard>
          )}

        </div>
      </div>
    </div>
  );
}
