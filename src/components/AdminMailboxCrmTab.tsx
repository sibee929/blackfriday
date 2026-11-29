import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Inbox,
  Mail,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';

export interface MailMessageItem {
  id: string;
  direction: 'inbound' | 'outbound';
  category: 'inbox' | 'sent' | 'automation';
  fromAddress: string;
  fromName?: string;
  toAddress: string;
  subject: string;
  text: string;
  messageId?: string;
  inReplyTo?: string;
  orderId?: string;
  read: boolean;
  status: 'received' | 'delivered' | 'queued' | 'sent' | 'failed';
  createdAt: string;
}

export interface UnifiedCrmContact {
  email: string;
  name: string;
  phone: string;
  city: string;
  country: string;
  tags: string[];
  notes: string;
  preferredLeathers: string;
  ordersCount: number;
  totalSpentEur: number;
  orderedItemsSummary: string;
  measurements: string;
  emailsCount: number;
  unreadInboundCount: number;
  lastActivityAt: string;
}

export interface EmailAutomationSettings {
  orderConfirmSubject: string;
  orderConfirmIntro: string;
  trackingSubject: string;
  trackingIntro: string;
  welcomeSubject: string;
  welcomeIntro: string;
}

interface AdminMailboxCrmTabProps {
  token: string;
  initialView?: 'mailbox' | 'crm' | 'automation';
  cfConfigured: boolean;
  cfAccountId: string;
  cfHasToken: boolean;
  cfFromAddress: string;
  cfFromName: string;
  autoOrderConfirmation: boolean;
  autoTrackingEmail: boolean;
  autoVoucherWelcome: boolean;
  onToast: (msg: string) => void;
  onRefreshParent: () => void;
}

const PRESET_TAGS = ['VIP', 'Raritäten-Liste', 'Sondermaß', 'Käufer', 'Angebot offen', 'Stammkunde'];

export const AdminMailboxCrmTab: React.FC<AdminMailboxCrmTabProps> = ({
  token,
  initialView = 'mailbox',
  cfConfigured,
  cfAccountId,
  cfHasToken,
  cfFromAddress,
  cfFromName,
  autoOrderConfirmation,
  autoTrackingEmail,
  autoVoucherWelcome,
  onToast,
  onRefreshParent,
}) => {
  const [subTab, setSubTab] = useState<'mailbox' | 'crm' | 'automation'>(initialView);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const [mailbox, setMailbox] = useState<MailMessageItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [contacts, setContacts] = useState<UnifiedCrmContact[]>([]);
  const [inboundSecret, setInboundSecret] = useState('');
  const [showWorkerSetup, setShowWorkerSetup] = useState(false);

  // Mailbox state
  const [mailFilter, setMailFilter] = useState<'all' | 'inbox' | 'sent' | 'automation'>('inbox');
  const [selectedMailId, setSelectedMailId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [composingNew, setComposingNew] = useState(false);
  const [composeDraft, setComposeDraft] = useState({ to: '', subject: '', text: '' });

  // CRM state
  const [crmSearch, setCrmSearch] = useState('');
  const [crmSegment, setCrmSegment] = useState<'all' | 'buyers' | 'rarities' | 'bespoke' | 'vip'>(
    'all'
  );
  const [selectedContactEmail, setSelectedContactEmail] = useState<string | null>(null);
  const [contactEdit, setContactEdit] = useState<{
    email: string;
    name: string;
    phone: string;
    city: string;
    country: string;
    preferredLeathers: string;
    notes: string;
    tags: string[];
  } | null>(null);
  const [showNewContactForm, setShowNewContactForm] = useState(false);

  // Automation & Cloudflare connection state
  const [cfForm, setCfForm] = useState({
    accountId: cfAccountId || '5e776f999c3f76f4b1bcf03f2147c34d',
    apiToken: '',
    fromAddress: cfFromAddress || 'service@mrkshi.com',
    fromName: cfFromName || 'MRKSHI Atelier',
    autoOrderConfirmation,
    autoTrackingEmail,
    autoVoucherWelcome,
  });
  const [testMailTo, setTestMailTo] = useState('');
  const [automationForm, setAutomationForm] = useState<EmailAutomationSettings>({
    orderConfirmSubject: 'Deine MRKSHI Bestellbestätigung ({{orderId}})',
    orderConfirmIntro:
      'Deine Bestellung ist bezahlt und liegt jetzt in unserem Lederatelier in Marokko zur Qualitäts- & Maßprüfung bereit.',
    trackingSubject: 'Dein MRKSHI Paket ({{orderId}}) ist unterwegs!',
    trackingIntro:
      'Deine handgefertigte Lederjacke hat unsere Endkontrolle bestanden und wurde im Gold-Seidenpapier & Atelier-Karton versendet.',
    welcomeSubject: 'Dein 10 € MRKSHI Code ({{code}}) & Zugang zur Raritäten-Liste',
    welcomeIntro:
      'Willkommen auf der MRKSHI Insider-Liste! Sobald neue Leder-Einzelteile und Sonderhäute im Atelier fertig sind, informieren wir dich zuerst.',
  });
  const [broadcastForm, setBroadcastForm] = useState({
    segment: 'rarities' as 'rarities' | 'buyers' | 'all',
    subject: 'Neu aus dem MRKSHI Atelier: Streng limitierte Leder-Raritäten',
    text: 'Wir haben heute im Atelier eine neue Kleinserie aus handselektierten Häuten fertiggestellt.\n\nAls Mitglied unserer Insider-Liste hast du Vorab-Zugriff, bevor die Stücke regulär vergriffen sind.',
    ctaLabel: 'Neue Leder-Unikate ansehen →',
    ctaUrl: 'https://www.mrkshi.com/#newsletter',
  });

  const loadHubData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/crm-mailbox', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        mailbox: MailMessageItem[];
        unreadCount: number;
        contacts: UnifiedCrmContact[];
        automation: EmailAutomationSettings;
        inboundSecret: string;
      };
      setMailbox(data.mailbox ?? []);
      setUnreadCount(data.unreadCount ?? 0);
      setContacts(data.contacts ?? []);
      if (data.automation) setAutomationForm(data.automation);
      if (data.inboundSecret) setInboundSecret(data.inboundSecret);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    setSubTab(initialView);
  }, [initialView]);

  useEffect(() => {
    loadHubData();
  }, [loadHubData]);

  const filteredMessages = useMemo(() => {
    if (mailFilter === 'inbox') return mailbox.filter((m) => m.direction === 'inbound');
    if (mailFilter === 'sent')
      return mailbox.filter((m) => m.direction === 'outbound' && m.category === 'sent');
    if (mailFilter === 'automation')
      return mailbox.filter((m) => m.direction === 'outbound' && m.category === 'automation');
    return mailbox;
  }, [mailbox, mailFilter]);

  const selectedMessage = useMemo(
    () => mailbox.find((m) => m.id === selectedMailId) ?? filteredMessages[0] ?? null,
    [mailbox, selectedMailId, filteredMessages]
  );

  const filteredContacts = useMemo(() => {
    const q = crmSearch.trim().toLowerCase();
    return contacts.filter((c) => {
      if (crmSegment === 'buyers' && c.ordersCount === 0) return false;
      if (crmSegment === 'rarities' && !c.tags.includes('Raritäten-Liste') && !c.preferredLeathers)
        return false;
      if (crmSegment === 'bespoke' && !c.tags.includes('Sondermaß') && !c.measurements)
        return false;
      if (crmSegment === 'vip' && !c.tags.includes('VIP')) return false;
      if (!q) return true;
      return (
        c.email.includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.preferredLeathers.toLowerCase().includes(q) ||
        c.notes.toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [contacts, crmSearch, crmSegment]);

  const selectContactForDetail = (c: UnifiedCrmContact) => {
    setSelectedContactEmail(c.email);
    setShowNewContactForm(false);
    setContactEdit({
      email: c.email,
      name: c.name,
      phone: c.phone,
      city: c.city,
      country: c.country || 'Germany',
      preferredLeathers: c.preferredLeathers,
      notes: c.notes,
      tags: [...c.tags],
    });
  };

  const handleOpenMail = async (msg: MailMessageItem) => {
    setSelectedMailId(msg.id);
    setComposingNew(false);
    setReplyText('');
    if (msg.direction === 'inbound' && !msg.read) {
      const res = await fetch(`/api/admin/mailbox/${encodeURIComponent(msg.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ read: true }),
      });
      const data = (await res.json()) as { mailbox?: MailMessageItem[]; unreadCount?: number };
      if (data.mailbox) setMailbox(data.mailbox);
      if (typeof data.unreadCount === 'number') setUnreadCount(data.unreadCount);
      onRefreshParent();
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMessage || !replyText.trim()) return;
    setBusy('reply');
    try {
      const targetEmail =
        selectedMessage.direction === 'inbound'
          ? selectedMessage.fromAddress
          : selectedMessage.toAddress;
      const cleanSubj = selectedMessage.subject.toLowerCase().startsWith('re:')
        ? selectedMessage.subject
        : `Re: ${selectedMessage.subject}`;
      const res = await fetch('/api/admin/mailbox/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          to: targetEmail,
          subject: cleanSubj,
          text: replyText.trim(),
          replyToId: selectedMessage.id,
          orderId: selectedMessage.orderId,
        }),
      });
      const data = (await res.json()) as {
        mailbox?: MailMessageItem[];
        contacts?: UnifiedCrmContact[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onToast(data.error ?? 'Antwort konnte nicht gesendet werden.');
        return;
      }
      if (data.mailbox) setMailbox(data.mailbox);
      if (data.contacts) setContacts(data.contacts);
      setReplyText('');
      onToast(data.message ?? 'Antwort über service@mrkshi.com gesendet!');
      onRefreshParent();
    } finally {
      setBusy(null);
    }
  };

  const handleSendNewMail = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('compose');
    try {
      const res = await fetch('/api/admin/mailbox/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(composeDraft),
      });
      const data = (await res.json()) as {
        mailbox?: MailMessageItem[];
        contacts?: UnifiedCrmContact[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onToast(data.error ?? 'E-Mail konnte nicht gesendet werden.');
        return;
      }
      if (data.mailbox) setMailbox(data.mailbox);
      if (data.contacts) setContacts(data.contacts);
      setComposingNew(false);
      setComposeDraft({ to: '', subject: '', text: '' });
      setMailFilter('sent');
      onToast(data.message ?? 'E-Mail erfolgreich gesendet!');
      onRefreshParent();
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteMail = async (id: string) => {
    const res = await fetch(`/api/admin/mailbox/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json()) as { mailbox?: MailMessageItem[]; unreadCount?: number };
    if (data.mailbox) setMailbox(data.mailbox);
    if (typeof data.unreadCount === 'number') setUnreadCount(data.unreadCount);
    if (selectedMailId === id) setSelectedMailId(null);
    onRefreshParent();
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactEdit) return;
    setBusy('save-crm');
    try {
      const res = await fetch('/api/admin/crm/contact', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(contactEdit),
      });
      const data = (await res.json()) as {
        contacts?: UnifiedCrmContact[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onToast(data.error ?? 'Kontakt konnte nicht gespeichert werden.');
        return;
      }
      if (data.contacts) setContacts(data.contacts);
      setShowNewContactForm(false);
      setSelectedContactEmail(contactEdit.email.trim().toLowerCase());
      onToast(data.message ?? 'Kundenakte gespeichert.');
      onRefreshParent();
    } finally {
      setBusy(null);
    }
  };

  const handleExportCrmCsv = async () => {
    setBusy('crm-csv');
    try {
      const res = await fetch('/api/admin/crm/export-csv', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const blob = new Blob([await res.text()], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mrkshi-kunden-crm-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(null);
    }
  };

  const handleSaveCfConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('save-cf');
    try {
      const res = await fetch('/api/admin/cloudflare-email', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ provider: 'cloudflare', ...cfForm }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      onToast(res.ok ? data.message ?? 'Cloudflare Email gespeichert.' : data.error ?? 'Fehler.');
      setCfForm((p) => ({ ...p, apiToken: '' }));
      onRefreshParent();
      await loadHubData();
    } finally {
      setBusy(null);
    }
  };

  const handleTestMail = async () => {
    if (!testMailTo.trim()) {
      onToast('Bitte eine Test-Empfängeradresse eingeben.');
      return;
    }
    setBusy('test-mail');
    try {
      const res = await fetch('/api/admin/test-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ to: testMailTo.trim() }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      onToast(res.ok ? data.message ?? 'Test-Mail gesendet!' : data.error ?? 'Fehler.');
      await loadHubData();
    } finally {
      setBusy(null);
    }
  };

  const handleSaveAutomationTexts = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('save-auto');
    try {
      const res = await fetch('/api/admin/email-automation', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(automationForm),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      onToast(res.ok ? data.message ?? 'Vorlagen gespeichert.' : data.error ?? 'Fehler.');
    } finally {
      setBusy(null);
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!window.confirm('Kampagne jetzt personalisiert an das gewählte CRM-Segment senden?'))
      return;
    setBusy('broadcast');
    try {
      const res = await fetch('/api/admin/email-automation/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(broadcastForm),
      });
      const data = (await res.json()) as {
        mailbox?: MailMessageItem[];
        message?: string;
        error?: string;
      };
      if (data.mailbox) setMailbox(data.mailbox);
      onToast(res.ok ? data.message ?? 'Kampagne gesendet!' : data.error ?? 'Fehler beim Senden.');
    } finally {
      setBusy(null);
    }
  };

  const workerSnippet = `export default {
  async email(message, env, ctx) {
    const rawBuf = await new Response(message.raw).arrayBuffer();
    const rawMime = new TextDecoder("utf-8", { fatal: false }).decode(rawBuf);
    await fetch("https://www.mrkshi.com/api/webhooks/inbound-email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-MRKSHI-Inbound-Secret": "${inboundSecret || 'SECRET_WIRD_GELADEN'}"
      },
      body: JSON.stringify({
        from: message.from,
        to: message.to,
        subject: message.headers.get("subject") || "(Kein Betreff)",
        messageId: message.headers.get("message-id") || "",
        inReplyTo: message.headers.get("in-reply-to") || "",
        rawMime: rawMime.slice(0, 60000)
      })
    });
  }
};`;

  const totalCrmRevenue = contacts.reduce((s, c) => s + c.totalSpentEur, 0);
  const buyersCount = contacts.filter((c) => c.ordersCount > 0).length;
  const raritiesCount = contacts.filter(
    (c) => c.tags.includes('Raritäten-Liste') || Boolean(c.preferredLeathers)
  ).length;

  return (
    <div className="space-y-5">
      {/* Top Sub-Navigation Bar */}
      <div className="p-3 rounded-xl bg-neutral-50 border border-black/12 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('mailbox')}
            className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-[12.5px] font-bold cursor-pointer ${
              subTab === 'mailbox'
                ? 'bg-black text-white'
                : 'bg-white text-black border border-black/15 hover:border-black'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            <span>Postfach ({mailbox.length})</span>
            {unreadCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-red-600 text-white text-[10.5px]">
                {unreadCount} neu
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSubTab('crm')}
            className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-[12.5px] font-bold cursor-pointer ${
              subTab === 'crm'
                ? 'bg-black text-white'
                : 'bg-white text-black border border-black/15 hover:border-black'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Kunden-CRM ({contacts.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('automation')}
            className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-[12.5px] font-bold cursor-pointer ${
              subTab === 'automation'
                ? 'bg-black text-white'
                : 'bg-white text-black border border-black/15 hover:border-black'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>E-Mail-Automation &amp; Cloudflare Setup</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`text-[11px] font-bold px-2.5 py-1 rounded border ${
              cfConfigured
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-amber-50 border-amber-300 text-amber-900'
            }`}
          >
            {cfConfigured
              ? `✓ ${cfFromAddress} aktiv`
              : '⚡ Cloudflare API-Token noch unter Automation eintragen'}
          </span>
          <button
            type="button"
            onClick={loadHubData}
            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-white border border-black/15 text-[12px] font-semibold hover:border-black cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* ================= 1. STRUKTURIERTES POSTFACH ================= */}
      {subTab === 'mailbox' && (
        <div className="space-y-4">
          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {[
                {
                  id: 'inbox' as const,
                  label: `Posteingang (${mailbox.filter((m) => m.direction === 'inbound').length})`,
                },
                {
                  id: 'sent' as const,
                  label: `Gesendet (${
                    mailbox.filter((m) => m.direction === 'outbound' && m.category === 'sent')
                      .length
                  })`,
                },
                {
                  id: 'automation' as const,
                  label: `Automatisch gesendet (${
                    mailbox.filter(
                      (m) => m.direction === 'outbound' && m.category === 'automation'
                    ).length
                  })`,
                },
                { id: 'all' as const, label: 'Alle Mails' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setMailFilter(f.id);
                    setComposingNew(false);
                  }}
                  className={`h-8 px-3 rounded-lg text-[12px] font-bold cursor-pointer border ${
                    mailFilter === f.id && !composingNew
                      ? 'bg-black text-white border-black'
                      : 'bg-white text-neutral-700 border-black/15 hover:border-black'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowWorkerSetup((v) => !v)}
                className="h-8 px-3 rounded-lg border border-black/20 bg-white text-[12px] font-semibold hover:border-black cursor-pointer"
              >
                {showWorkerSetup ? 'Posteingangs-Setup schließen' : '📥 Posteingang verbinden'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setComposingNew(true);
                  setComposeDraft({ to: '', subject: '', text: '' });
                }}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-black text-white text-[12px] font-bold hover:bg-neutral-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Neue E-Mail schreiben</span>
              </button>
            </div>
          </div>

          {/* Collapsible 60-Second Cloudflare Inbound Worker Bridge */}
          {showWorkerSetup && (
            <div className="p-4 rounded-xl border-2 border-black bg-neutral-50 space-y-2.5 text-[12.5px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-bold text-[14px]">
                    So landen alle Kunden-Antworten an service@mrkshi.com direkt hier im Postfach:
                  </h4>
                  <p className="text-neutral-600">
                    1. In Cloudflare links auf <strong>Workers &amp; Pages → Create Worker</strong>{' '}
                    (Name z. B. <span className="font-mono">mrkshi-inbox</span>) → Code unten
                    einfügen → <strong>Deploy</strong>.<br />
                    2. Unter <strong>Email → Email Routing → Routing Rules</strong> bei{' '}
                    <span className="font-mono">service@mrkshi.com</span> Aktion{' '}
                    <strong>Send to a Worker → mrkshi-inbox</strong> wählen. Fertig!
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(workerSnippet);
                    onToast('Cloudflare Worker-Code in die Zwischenablage kopiert!');
                  }}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-black text-white text-[12px] font-bold cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Worker-Code kopieren</span>
                </button>
              </div>
              <pre className="p-3 rounded-lg bg-neutral-900 text-emerald-300 font-mono text-[11px] overflow-x-auto">
                {workerSnippet}
              </pre>
            </div>
          )}

          {/* Compose New Email Panel */}
          {composingNew ? (
            <form
              onSubmit={handleSendNewMail}
              className="p-5 rounded-xl border-2 border-black bg-white space-y-3 text-[13px]"
            >
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-[15px]">
                  Neue E-Mail senden (Absender: {cfFromAddress})
                </h4>
                <button
                  type="button"
                  onClick={() => setComposingNew(false)}
                  className="text-[12px] underline cursor-pointer"
                >
                  Zurück zum Postfach
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-bold">An (Kunden-E-Mail)</span>
                  <input
                    type="email"
                    required
                    value={composeDraft.to}
                    onChange={(e) => setComposeDraft({ ...composeDraft, to: e.target.value })}
                    placeholder="kunde@beispiel.de"
                    className="mt-1 w-full h-9 px-3 rounded-lg border border-black/20"
                  />
                </label>
                <label className="block">
                  <span className="font-bold">Betreff</span>
                  <input
                    required
                    value={composeDraft.subject}
                    onChange={(e) => setComposeDraft({ ...composeDraft, subject: e.target.value })}
                    placeholder="Deine Anfrage bei MRKSHI Atelier"
                    className="mt-1 w-full h-9 px-3 rounded-lg border border-black/20"
                  />
                </label>
              </div>
              <label className="block">
                <span className="font-bold">Nachricht</span>
                <textarea
                  required
                  rows={6}
                  value={composeDraft.text}
                  onChange={(e) => setComposeDraft({ ...composeDraft, text: e.target.value })}
                  placeholder="Hallo ..., vielen Dank für deine Nachricht an unser Atelier..."
                  className="mt-1 w-full p-3 rounded-lg border border-black/20"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={busy === 'compose'}
                  className="inline-flex items-center gap-1.5 h-10 px-5 rounded-lg bg-black text-white font-bold cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>{busy === 'compose' ? 'Sendet…' : 'Jetzt absenden'}</span>
                </button>
              </div>
            </form>
          ) : (
            /* 2-Column Split Inbox */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[430px]">
              {/* Left Message List */}
              <div className="lg:col-span-5 border border-black/15 rounded-xl bg-white overflow-hidden flex flex-col max-h-[540px]">
                <div className="flex-1 overflow-y-auto divide-y divide-black/10">
                  {filteredMessages.length === 0 ? (
                    <div className="p-8 text-center text-neutral-500 text-[13px]">
                      <Mail className="w-7 h-7 mx-auto mb-2 text-neutral-400" />
                      <p className="font-semibold text-black">Noch keine E-Mails in diesem Ordner.</p>
                      <p className="text-[12px] mt-1">
                        Alle Bestell-, Tracking- und Kundenmails an {cfFromAddress} erscheinen
                        automatisch hier.
                      </p>
                    </div>
                  ) : (
                    filteredMessages.map((m) => {
                      const active = selectedMessage?.id === m.id;
                      const peer =
                        m.direction === 'inbound'
                          ? m.fromName || m.fromAddress
                          : `An: ${m.toAddress}`;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleOpenMail(m)}
                          className={`w-full text-left p-3.5 transition-colors cursor-pointer block ${
                            active ? 'bg-neutral-100' : 'hover:bg-neutral-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12.5px] font-bold text-black truncate flex items-center gap-1.5">
                              {m.direction === 'inbound' && !m.read && (
                                <span className="w-2 h-2 rounded-full bg-red-600 shrink-0" />
                              )}
                              {peer}
                            </span>
                            <span className="text-[10.5px] text-neutral-500 shrink-0">
                              {new Date(m.createdAt).toLocaleDateString('de-DE', {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <p className="text-[12.5px] font-semibold text-neutral-900 truncate mt-0.5">
                            {m.subject}
                          </p>
                          <div className="mt-1 flex items-center justify-between gap-2">
                            <span className="text-[11.5px] text-neutral-500 truncate">
                              {m.text.slice(0, 70)}
                            </span>
                            {m.orderId && (
                              <span className="px-1.5 py-0.5 rounded bg-black text-white font-mono text-[10px] font-bold shrink-0">
                                {m.orderId}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Message Reader & Instant Reply */}
              <div className="lg:col-span-7 border border-black/15 rounded-xl bg-white p-4 sm:p-5 flex flex-col justify-between">
                {!selectedMessage ? (
                  <div className="py-16 text-center text-neutral-500 text-[13px]">
                    Wähle links eine E-Mail aus oder klicke oben auf „Neue E-Mail schreiben“.
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="pb-3 border-b border-black/10 flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10.5px] font-bold uppercase ${
                              selectedMessage.direction === 'inbound'
                                ? 'bg-blue-50 text-blue-900 border border-blue-200'
                                : 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                            }`}
                          >
                            {selectedMessage.direction === 'inbound'
                              ? 'Eingang'
                              : selectedMessage.status}
                          </span>
                          {selectedMessage.orderId && (
                            <span className="px-2 py-0.5 rounded bg-black text-white font-mono text-[11px] font-bold">
                              Bestellung {selectedMessage.orderId}
                            </span>
                          )}
                          <span className="text-[11.5px] text-neutral-500">
                            {new Date(selectedMessage.createdAt).toLocaleString('de-DE')}
                          </span>
                        </div>
                        <h4 className="mt-1.5 text-[16px] font-bold text-black">
                          {selectedMessage.subject}
                        </h4>
                        <p className="text-[12px] text-neutral-600 mt-0.5">
                          <strong>Von:</strong> {selectedMessage.fromName || ''}{' '}
                          &lt;{selectedMessage.fromAddress}&gt; · <strong>An:</strong>{' '}
                          {selectedMessage.toAddress}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteMail(selectedMessage.id)}
                        title="E-Mail löschen"
                        className="p-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="p-3.5 rounded-lg bg-neutral-50 border border-black/8 text-[13px] leading-relaxed whitespace-pre-wrap max-h-[240px] overflow-y-auto">
                      {selectedMessage.text}
                    </div>

                    <form onSubmit={handleSendReply} className="space-y-2 pt-2 border-t border-black/10">
                      <label className="block text-[12px] font-bold">
                        Direkt über {cfFromAddress} antworten an{' '}
                        {selectedMessage.direction === 'inbound'
                          ? selectedMessage.fromAddress
                          : selectedMessage.toAddress}
                        :
                      </label>
                      <textarea
                        rows={3}
                        required
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Deine Antwort hier eingeben…"
                        className="w-full p-3 rounded-lg border border-black/20 text-[13px]"
                      />
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={busy === 'reply'}
                          className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-black text-white text-[12.5px] font-bold hover:bg-neutral-800 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{busy === 'reply' ? 'Sendet…' : 'Antwort senden'}</span>
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= 2. 360° KUNDEN-CRM ================= */}
      {subTab === 'crm' && (
        <div className="space-y-4">
          {/* CRM KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl border border-black/12 bg-white">
              <span className="text-[11px] font-bold uppercase text-neutral-500">
                Kontakte gesamt
              </span>
              <p className="text-[22px] font-bold tabular-nums mt-0.5">{contacts.length}</p>
            </div>
            <div className="p-3.5 rounded-xl border border-black/12 bg-white">
              <span className="text-[11px] font-bold uppercase text-neutral-500">
                Zahlende Käufer
              </span>
              <p className="text-[22px] font-bold tabular-nums mt-0.5">{buyersCount}</p>
            </div>
            <div className="p-3.5 rounded-xl border border-black/12 bg-white">
              <span className="text-[11px] font-bold uppercase text-neutral-500">
                Raritäten-Leads
              </span>
              <p className="text-[22px] font-bold tabular-nums mt-0.5">{raritiesCount}</p>
            </div>
            <div className="p-3.5 rounded-xl border border-black/12 bg-black text-white">
              <span className="text-[11px] font-bold uppercase text-white/70">CRM Gesamtumsatz</span>
              <p className="text-[22px] font-bold tabular-nums mt-0.5">
                {totalCrmRevenue.toFixed(2).replace('.', ',')} €
              </p>
            </div>
          </div>

          {/* Search, Segment & Export Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5 flex-1">
              <div className="relative min-w-[210px]">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={crmSearch}
                  onChange={(e) => setCrmSearch(e.target.value)}
                  placeholder="Name, Mail, Leder, Stadt suchen…"
                  className="h-8 pl-8 pr-3 rounded-lg border border-black/20 text-[12px] w-full"
                />
              </div>
              {[
                { id: 'all' as const, label: 'Alle' },
                { id: 'buyers' as const, label: 'Käufer' },
                { id: 'rarities' as const, label: 'Raritäten-Liste' },
                { id: 'bespoke' as const, label: 'Sondermaß' },
                { id: 'vip' as const, label: 'VIP' },
              ].map((seg) => (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => setCrmSegment(seg.id)}
                  className={`h-8 px-2.5 rounded-lg text-[11.5px] font-bold border cursor-pointer ${
                    crmSegment === seg.id
                      ? 'bg-black text-white border-black'
                      : 'bg-white text-neutral-700 border-black/15 hover:border-black'
                  }`}
                >
                  {seg.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowNewContactForm(true);
                  setSelectedContactEmail(null);
                  setContactEdit({
                    email: '',
                    name: '',
                    phone: '',
                    city: '',
                    country: 'Germany',
                    preferredLeathers: '',
                    notes: '',
                    tags: ['VIP'],
                  });
                }}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-black bg-white text-[12px] font-bold hover:bg-neutral-100 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>+ Kontakt</span>
              </button>
              <button
                type="button"
                disabled={busy === 'crm-csv'}
                onClick={handleExportCrmCsv}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-black text-white text-[12px] font-bold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CRM CSV</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left Contacts List */}
            <div className="lg:col-span-6 border border-black/15 rounded-xl bg-white overflow-hidden max-h-[520px] overflow-y-auto divide-y divide-black/10">
              {filteredContacts.length === 0 ? (
                <div className="p-10 text-center text-neutral-500 text-[13px]">
                  Noch keine Kundenkontakte vorhanden — jeder neue Käufer, Newsletter-Lead und jede
                  Kunden-Mail wird hier automatisch gesammelt.
                </div>
              ) : (
                filteredContacts.map((c) => {
                  const active = selectedContactEmail === c.email && !showNewContactForm;
                  return (
                    <button
                      key={c.email}
                      type="button"
                      onClick={() => selectContactForDetail(c)}
                      className={`w-full text-left p-3.5 transition-colors cursor-pointer block ${
                        active ? 'bg-neutral-100' : 'hover:bg-neutral-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[13px] text-black truncate">{c.name}</span>
                        <span className="font-mono text-[12px] font-bold text-black shrink-0">
                          {c.totalSpentEur > 0
                            ? `${c.totalSpentEur.toFixed(0)} € (${c.ordersCount}×)`
                            : 'Lead'}
                        </span>
                      </div>
                      <p className="text-[12px] text-neutral-600 truncate">{c.email}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {c.tags.map((t) => (
                          <span
                            key={t}
                            className="px-1.5 py-0.2 rounded bg-neutral-200/80 text-black text-[10px] font-bold"
                          >
                            {t}
                          </span>
                        ))}
                        {c.preferredLeathers && (
                          <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-950 text-[10px] font-semibold truncate max-w-[200px]">
                            🧥 {c.preferredLeathers}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Right 360° Customer Dossier */}
            <div className="lg:col-span-6 border border-black/15 rounded-xl bg-white p-4 sm:p-5">
              {!contactEdit ? (
                <div className="py-16 text-center text-neutral-500 text-[13px]">
                  Klicke links auf einen Kontakt, um Bestellungen, gesuchte Ledertypen, Körpermaße,
                  Notizen und E-Mails zu sehen.
                </div>
              ) : (
                <form onSubmit={handleSaveContact} className="space-y-3 text-[12.5px]">
                  <div className="flex items-center justify-between pb-2 border-b border-black/10">
                    <h4 className="font-bold text-[15px]">
                      {showNewContactForm ? 'Neuen Kundenkontakt anlegen' : '360° Kundenakte'}
                    </h4>
                    {!showNewContactForm && (
                      <div className="flex items-center gap-1.5">
                        {contactEdit.phone && (
                          <a
                            href={`https://wa.me/${contactEdit.phone.replace(/[^\d]/g, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded bg-[#25D366]/15 text-[#126E35] border border-[#25D366]/35 text-[11.5px] font-bold"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>WhatsApp</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setSubTab('mailbox');
                            setComposingNew(true);
                            setComposeDraft({
                              to: contactEdit.email,
                              subject: 'Persönliche Nachricht aus dem MRKSHI Atelier',
                              text: `Hallo ${contactEdit.name || ''},\n\n`,
                            });
                          }}
                          className="inline-flex items-center gap-1 h-7 px-2.5 rounded bg-black text-white text-[11.5px] font-bold cursor-pointer"
                        >
                          <Mail className="w-3 h-3" />
                          <span>E-Mail schreiben</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="block">
                      <span className="font-bold">E-Mail</span>
                      <input
                        type="email"
                        required
                        readOnly={!showNewContactForm}
                        value={contactEdit.email}
                        onChange={(e) => setContactEdit({ ...contactEdit, email: e.target.value })}
                        className="mt-1 w-full h-8 px-2.5 rounded border border-black/20 bg-neutral-50"
                      />
                    </label>
                    <label className="block">
                      <span className="font-bold">Name</span>
                      <input
                        value={contactEdit.name}
                        onChange={(e) => setContactEdit({ ...contactEdit, name: e.target.value })}
                        className="mt-1 w-full h-8 px-2.5 rounded border border-black/20"
                      />
                    </label>
                    <label className="block">
                      <span className="font-bold">Telefon / WhatsApp</span>
                      <input
                        value={contactEdit.phone}
                        onChange={(e) => setContactEdit({ ...contactEdit, phone: e.target.value })}
                        className="mt-1 w-full h-8 px-2.5 rounded border border-black/20"
                      />
                    </label>
                    <label className="block">
                      <span className="font-bold">Stadt</span>
                      <input
                        value={contactEdit.city}
                        onChange={(e) => setContactEdit({ ...contactEdit, city: e.target.value })}
                        className="mt-1 w-full h-8 px-2.5 rounded border border-black/20"
                      />
                    </label>
                  </div>

                  <div>
                    <span className="font-bold block mb-1">Tags (anklicken)</span>
                    <div className="flex flex-wrap gap-1">
                      {PRESET_TAGS.map((tag) => {
                        const on = contactEdit.tags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() =>
                              setContactEdit({
                                ...contactEdit,
                                tags: on
                                  ? contactEdit.tags.filter((t) => t !== tag)
                                  : [...contactEdit.tags, tag],
                              })
                            }
                            className={`px-2 py-0.5 rounded text-[11px] font-bold border cursor-pointer ${
                              on
                                ? 'bg-black text-white border-black'
                                : 'bg-white text-neutral-700 border-black/20'
                            }`}
                          >
                            {on ? `✓ ${tag}` : `+ ${tag}`}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="block">
                    <span className="font-bold">Gesuchte Ledertypen / Raritäten</span>
                    <input
                      value={contactEdit.preferredLeathers}
                      onChange={(e) =>
                        setContactEdit({ ...contactEdit, preferredLeathers: e.target.value })
                      }
                      placeholder="z. B. Kroko Vintage Tabac, Reptile Blue Patrol"
                      className="mt-1 w-full h-8 px-2.5 rounded border border-black/20"
                    />
                  </label>

                  <label className="block">
                    <span className="font-bold">Interne Atelier-Notizen &amp; Sonderwünsche</span>
                    <textarea
                      rows={3}
                      value={contactEdit.notes}
                      onChange={(e) => setContactEdit({ ...contactEdit, notes: e.target.value })}
                      placeholder="z. B. Sucht Reisetasche in Dunkelbraun, Ärmel +2 cm..."
                      className="mt-1 w-full p-2.5 rounded border border-black/20"
                    />
                  </label>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={busy === 'save-crm'}
                      className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#16A34A] text-white font-bold cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Kundenakte speichern</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= 3. AUTOMATISIERUNG & CLOUDFLARE EMAIL ($5/MO) ================= */}
      {subTab === 'automation' && (
        <div className="space-y-6">
          {/* A. Cloudflare Email Connection ($5/mo Workers Paid) */}
          <form
            onSubmit={handleSaveCfConnection}
            className="p-5 rounded-xl border-2 border-black bg-white space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span className="inline-block px-2 py-0.5 rounded bg-black text-white text-[10.5px] font-bold uppercase">
                  1. CLOUDFLARE EMAIL VERBINDUNG ($5/MONAT WORKERS PAID)
                </span>
                <h4 className="mt-1 text-[16px] font-bold text-black">
                  Verbindung zu {cfForm.fromAddress} (Account-ID vorausgefüllt)
                </h4>
                <p className="text-[12px] text-neutral-600">
                  Nach Aktivierung von Workers Paid in Cloudflare einmal{' '}
                  <strong>mrkshi.com onboarden</strong> und deinen API-Token (Berechtigung{' '}
                  <em>Email Sending: Edit</em>) hier speichern.
                </p>
              </div>
              <a
                href="https://dash.cloudflare.com/5e776f999c3f76f4b1bcf03f2147c34d/email-service/sending/onboarding"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-black text-white text-[12px] font-bold"
              >
                <span>Cloudflare Onboarding öffnen</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[12.5px]">
              <label className="block">
                <span className="font-bold">Cloudflare Account-ID</span>
                <input
                  value={cfForm.accountId}
                  onChange={(e) => setCfForm({ ...cfForm, accountId: e.target.value })}
                  className="mt-1 w-full h-9 px-3 rounded-lg border border-black/20 font-mono text-[12px]"
                />
              </label>
              <label className="block">
                <span className="font-bold">
                  Cloudflare API-Token {cfHasToken ? '(✓ hinterlegt)' : ''}
                </span>
                <input
                  type="password"
                  value={cfForm.apiToken}
                  onChange={(e) => setCfForm({ ...cfForm, apiToken: e.target.value })}
                  placeholder={cfHasToken ? '•••••••• (gespeichert)' : 'API-Token hier einfügen…'}
                  className="mt-1 w-full h-9 px-3 rounded-lg border border-black/20 font-mono text-[12px]"
                />
              </label>
              <label className="block">
                <span className="font-bold">Absender-E-Mail</span>
                <input
                  type="email"
                  value={cfForm.fromAddress}
                  onChange={(e) => setCfForm({ ...cfForm, fromAddress: e.target.value })}
                  className="mt-1 w-full h-9 px-3 rounded-lg border border-black/20"
                />
              </label>
              <label className="block">
                <span className="font-bold">Absender-Name</span>
                <input
                  value={cfForm.fromName}
                  onChange={(e) => setCfForm({ ...cfForm, fromName: e.target.value })}
                  className="mt-1 w-full h-9 px-3 rounded-lg border border-black/20"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-5 text-[12.5px] font-semibold">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfForm.autoOrderConfirmation}
                  onChange={(e) =>
                    setCfForm({ ...cfForm, autoOrderConfirmation: e.target.checked })
                  }
                  className="w-4 h-4 accent-black"
                />
                <span>⚡ Auto-Bestellbestätigung nach Kauf</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfForm.autoTrackingEmail}
                  onChange={(e) => setCfForm({ ...cfForm, autoTrackingEmail: e.target.checked })}
                  className="w-4 h-4 accent-black"
                />
                <span>⚡ Auto-Tracking-Mail bei Versand</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfForm.autoVoucherWelcome}
                  onChange={(e) => setCfForm({ ...cfForm, autoVoucherWelcome: e.target.checked })}
                  className="w-4 h-4 accent-black"
                />
                <span>⚡ Auto-TREUE10-Mail bei Raritäten-Eintrag</span>
              </label>
            </div>

            <div className="pt-3 border-t border-black/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-1 min-w-[240px]">
                <input
                  type="email"
                  value={testMailTo}
                  onChange={(e) => setTestMailTo(e.target.value)}
                  placeholder="deine@email.de für Test…"
                  className="h-9 px-3 rounded-lg border border-black/20 text-[12.5px] max-w-xs w-full"
                />
                <button
                  type="button"
                  disabled={busy === 'test-mail'}
                  onClick={handleTestMail}
                  className="h-9 px-3.5 rounded-lg border border-black bg-neutral-50 text-[12px] font-bold hover:bg-black hover:text-white cursor-pointer"
                >
                  Test-Mail senden
                </button>
              </div>
              <button
                type="submit"
                disabled={busy === 'save-cf'}
                className="h-9 px-5 rounded-lg bg-[#16A34A] text-white text-[12.5px] font-bold cursor-pointer"
              >
                ✓ Verbindung &amp; Schalter speichern
              </button>
            </div>
          </form>

          {/* B. Automated Email Templates Editor */}
          <form
            onSubmit={handleSaveAutomationTexts}
            className="p-5 rounded-xl border border-black/15 bg-white space-y-4 text-[12.5px]"
          >
            <div>
              <h4 className="text-[15px] font-bold text-black">
                2. Automatische E-Mail-Vorlagen anpassen
              </h4>
              <p className="text-[12px] text-neutral-600">
                Platzhalter <span className="font-mono">{'{{orderId}}'}</span> und{' '}
                <span className="font-mono">{'{{code}}'}</span> werden automatisch eingesetzt.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-neutral-50 border border-black/10 space-y-2">
                <span className="font-bold text-black block">A · Bestellbestätigung</span>
                <input
                  value={automationForm.orderConfirmSubject}
                  onChange={(e) =>
                    setAutomationForm({ ...automationForm, orderConfirmSubject: e.target.value })
                  }
                  className="w-full h-8 px-2.5 rounded border border-black/20 bg-white"
                />
                <textarea
                  rows={3}
                  value={automationForm.orderConfirmIntro}
                  onChange={(e) =>
                    setAutomationForm({ ...automationForm, orderConfirmIntro: e.target.value })
                  }
                  className="w-full p-2 rounded border border-black/20 bg-white"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-neutral-50 border border-black/10 space-y-2">
                <span className="font-bold text-black block">B · Versand &amp; Tracking</span>
                <input
                  value={automationForm.trackingSubject}
                  onChange={(e) =>
                    setAutomationForm({ ...automationForm, trackingSubject: e.target.value })
                  }
                  className="w-full h-8 px-2.5 rounded border border-black/20 bg-white"
                />
                <textarea
                  rows={3}
                  value={automationForm.trackingIntro}
                  onChange={(e) =>
                    setAutomationForm({ ...automationForm, trackingIntro: e.target.value })
                  }
                  className="w-full p-2 rounded border border-black/20 bg-white"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-neutral-50 border border-black/10 space-y-2">
                <span className="font-bold text-black block">C · TREUE10 Willkommens-Mail</span>
                <input
                  value={automationForm.welcomeSubject}
                  onChange={(e) =>
                    setAutomationForm({ ...automationForm, welcomeSubject: e.target.value })
                  }
                  className="w-full h-8 px-2.5 rounded border border-black/20 bg-white"
                />
                <textarea
                  rows={3}
                  value={automationForm.welcomeIntro}
                  onChange={(e) =>
                    setAutomationForm({ ...automationForm, welcomeIntro: e.target.value })
                  }
                  className="w-full p-2 rounded border border-black/20 bg-white"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy === 'save-auto'}
                className="h-9 px-4 rounded-lg bg-black text-white font-bold cursor-pointer"
              >
                ✓ Vorlagen speichern
              </button>
            </div>
          </form>

          {/* C. Send New Leather Drop / Rarity Update to CRM Segment */}
          <form
            onSubmit={handleSendBroadcast}
            className="p-5 rounded-xl border border-black/15 bg-neutral-50 space-y-3 text-[12.5px]"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-black" />
              <h4 className="text-[15px] font-bold text-black">
                3. Neue Leder-Rarität / Update direkt an CRM-Liste senden
              </h4>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block">
                <span className="font-bold">Empfänger-Gruppe</span>
                <select
                  value={broadcastForm.segment}
                  onChange={(e) =>
                    setBroadcastForm({
                      ...broadcastForm,
                      segment: e.target.value as 'rarities' | 'buyers' | 'all',
                    })
                  }
                  className="mt-1 w-full h-9 px-2.5 rounded border border-black/20 bg-white font-semibold"
                >
                  <option value="rarities">Nur Raritäten-Interessenten ({raritiesCount})</option>
                  <option value="buyers">Alle bisherigen Käufer ({buyersCount})</option>
                  <option value="all">Gesamtes CRM ({contacts.length})</option>
                </select>
              </label>
              <label className="block sm:col-span-2">
                <span className="font-bold">Betreff</span>
                <input
                  required
                  value={broadcastForm.subject}
                  onChange={(e) => setBroadcastForm({ ...broadcastForm, subject: e.target.value })}
                  className="mt-1 w-full h-9 px-2.5 rounded border border-black/20 bg-white"
                />
              </label>
            </div>
            <label className="block">
              <span className="font-bold">Nachricht (wird persönlich mit „Hallo Name“ begrüßt)</span>
              <textarea
                rows={4}
                required
                value={broadcastForm.text}
                onChange={(e) => setBroadcastForm({ ...broadcastForm, text: e.target.value })}
                className="mt-1 w-full p-2.5 rounded border border-black/20 bg-white"
              />
            </label>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy === 'broadcast'}
                className="inline-flex items-center gap-1.5 h-10 px-5 rounded-lg bg-black text-white font-bold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{busy === 'broadcast' ? 'Sendet…' : 'Update jetzt versenden'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
