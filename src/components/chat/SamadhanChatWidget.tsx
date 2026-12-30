"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  ClipboardList,
  Droplets,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import type { ChatCardPayload } from "@/app/api/chat/route";
import { formatLocalizedNumber, toLocalizedDigits, type LangCode } from "@/lib/i18n";
import { usePortalLang } from "@/lib/use-portal-lang";
import type { UserRole } from "@/lib/types";

interface ChatSessionInfo {
  isAuthenticated: boolean;
  userId: string | null;
  role: UserRole;
  actorName: string;
  departmentIds: string[];
  categoryIds: string[];
}

interface ClarificationItem {
  request_id: string;
  grievance_id: string;
  requested_by_role: string;
  requested_by_name: string;
  question: string;
  created_at: string;
}

interface CommItem {
  comm_id: string;
  subject: string;
  body: string;
  sender_user_id: string;
  sender_name: string;
  sender_role: string;
  recipient_user_id: string | null;
  recipient_name?: string;
  is_read: number;
  created_at: string;
}

interface RecipientOption {
  user_id: string;
  full_name: string;
  role: UserRole;
  designation: string;
  departmentIds: string[];
}

interface FollowUpOption {
  label: string;
  prompt?: string;
  href?: string;
}

interface ChatMessage {
  id: string;
  sender: "user" | "bot";
  text: string;
  timestamp: string;
  card?: ChatCardPayload | null;
  followUps?: FollowUpOption[];
}

interface QuickCardDef {
  id: string;
  icon: "water" | "complaint" | "track" | "dept" | "queue" | "team";
  title: string;
  subtitle: string;
  guided?: "water" | "complaint" | "track" | "dept" | "staff_track";
  prompt?: string;
  switchTab?: "messages";
}

interface SpeechRecLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const ROLE_SUBTITLE_MAP: Record<UserRole, string> = {
  CITIZEN: "Nanded Citizen Assistant",
  DEPT_OFFICER: "Department Officer Copilot",
  CATEGORY_OFFICER: "Grievance Officer Copilot",
  DEPT_STAFF: "Field Staff Assistant",
  ADMIN: "Super Admin Copilot",
};

function formatChatTime(date = new Date()): string {
  return date
    .toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true })
    .toLowerCase();
}

function localizedText(lang: LangCode, en: string, hi: string, mr: string): string {
  if (lang === "hi") return hi;
  if (lang === "mr") return mr;
  return en;
}

function getQuickCards(
  lang: LangCode,
  isStaffUser: boolean,
  role?: UserRole
): QuickCardDef[] {
  if (isStaffUser) {
    const kpiPrompt =
      role === "ADMIN"
        ? "Show live platform KPIs summary"
        : role === "DEPT_STAFF"
          ? "Show my field tasks summary"
          : "Show my pending queue summary";
    const kpiTitle =
      role === "ADMIN"
        ? "Platform KPIs"
        : role === "DEPT_STAFF"
          ? "My Field Tasks"
          : "My Queue Summary";
    const kpiSubtitle =
      role === "ADMIN"
        ? "Live totals, SLA breaches, open cases"
        : role === "DEPT_STAFF"
          ? "Assigned, in progress, overdue"
          : "Open complaints, SLA & holds";

    return [
      { id: "q-kpi", icon: "queue", title: kpiTitle, subtitle: kpiSubtitle, prompt: kpiPrompt },
      {
        id: "q-track",
        icon: "track",
        title: "Track GRV / TSK",
        subtitle: "Inspect case or field task ID",
        guided: "staff_track",
      },
      {
        id: "q-team",
        icon: "team",
        title: "Team Chat",
        subtitle: "Direct messages with officers",
        switchTab: "messages",
      },
      {
        id: "q-dept",
        icon: "dept",
        title: "20 Departments",
        subtitle: "View Nanded district directory",
        prompt: "List departments",
      },
    ];
  }

  return [
    {
      id: "c-water",
      icon: "water",
      title: localizedText(lang, "Water Services", "जल सेवाएं", "पाणी पुरवठा सेवा"),
      subtitle: localizedText(
        lang,
        "Pipeline leak, supply, tankers",
        "पाइप लीकेज, पानी सप्लाई, टैंकर",
        "पाईप गळती, पाणीपुरवठा, टँकर"
      ),
      guided: "water",
    },
    {
      id: "c-complaint",
      icon: "complaint",
      title: localizedText(lang, "File Complaint", "शिकायत दर्ज करें", "तक्रार नोंदवा"),
      subtitle: localizedText(
        lang,
        "Roads, street lights, garbage",
        "सड़क, स्ट्रीट लाइट, कचरा, नाली",
        "रस्ते, पथदिवे, कचरा, गटार"
      ),
      guided: "complaint",
    },
    {
      id: "c-track",
      icon: "track",
      title: localizedText(lang, "Track Complaint", "शिकायत ट्रैक करें", "तक्रार ट्रॅक करा"),
      subtitle: localizedText(
        lang,
        "Live status via GRV- ID",
        "GRV- आईडी से लाइव स्थिति",
        "GRV- आयडीवरून थेट स्थिती"
      ),
      guided: "track",
    },
    {
      id: "c-dept",
      icon: "dept",
      title: localizedText(lang, "Departments & Help", "विभाग व सहायता", "विभाग व मदत"),
      subtitle: localizedText(
        lang,
        "28 departments, 16 talukas, OTP",
        "२८ विभाग, १६ तालुके, पासवर्ड",
        "२८ विभाग, १६ तालुके, पासवर्ड"
      ),
      guided: "dept",
    },
  ];
}

function welcomeTextForRole(lang: LangCode, session: ChatSessionInfo | null): string {
  if (session?.isAuthenticated && session.role === "ADMIN") {
    return `Namaste ${session.actorName}! How can I assist you today? Ask for live district KPIs, look up any GRV- or TSK- ID, or open Team Chat.`;
  }
  if (session?.isAuthenticated && (session.role === "DEPT_OFFICER" || session.role === "CATEGORY_OFFICER")) {
    return `Namaste ${session.actorName.split("—")[0]?.trim()}! Ask for your queue summary, check any GRV-/TSK- ID, or message field staff in Team Chat.`;
  }
  if (session?.isAuthenticated && session.role === "DEPT_STAFF") {
    return `Namaste ${session.actorName.split("—")[0]?.trim()}! Check your assigned field tasks, inspect overdue work, or message your Department Officer.`;
  }
  return localizedText(
    lang,
    "Namaste! Welcome to SamadhanSetu Nanded. How can I assist you today?",
    "नमस्ते! समाधानसेतु नांदेड़ पोर्टल में आपका स्वागत है। आज मैं आपकी किस प्रकार सहायता कर सकता हूँ?",
    "नमस्कार! समाधानसेतू नांदेड पोर्टलवर तुमचे स्वागत आहे. आज मी तुम्हाला कशी मदत करू शकतो?"
  );
}

function SamadhanAiLogo({ className = "w-8 h-8" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`rounded-full bg-[#FFFDFB] flex items-center justify-center overflow-hidden shrink-0 ${className}`}
    >
      <Image
        src="/images/landing/samadhansetu-round-logo.png"
        alt=""
        width={40}
        height={40}
        draggable={false}
        className="w-full h-full object-cover scale-[1.14] pointer-events-none select-none"
      />
    </span>
  );
}

export function SamadhanChatWidget() {
  const pathname = usePathname();
  const [portalLang] = usePortalLang();
  const [lang, setLang] = useState<LangCode>(portalLang);

  useEffect(() => {
    setLang(portalLang);
  }, [portalLang]);

  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"assistant" | "messages">("assistant");

  const [sessionInfo, setSessionInfo] = useState<ChatSessionInfo | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [clarifications, setClarifications] = useState<ClarificationItem[]>([]);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyBusyId, setReplyBusyId] = useState<string | null>(null);
  const [replyNotice, setReplyNotice] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);

  // Team Chat state
  const [comms, setComms] = useState<CommItem[]>([]);
  const [recipients, setRecipients] = useState<RecipientOption[]>([]);
  const [selectedRecipientId, setSelectedRecipientId] = useState("");
  const [teamBody, setTeamBody] = useState("");
  const [teamBusy, setTeamBusy] = useState(false);
  const [teamNotice, setTeamNotice] = useState<string | null>(null);
  const [loadingComms, setLoadingComms] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const recRef = useRef<SpeechRecLike | null>(null);
  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const dragMovedRef = useRef(false);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
    width: number;
    height: number;
  } | null>(null);

  const [btnPos, setBtnPos] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const clampBtnPos = useCallback((x: number, y: number, w = 52, h = 52) => {
    if (typeof window === "undefined") return { x, y };
    const pad = 8;
    const maxX = Math.max(pad, window.innerWidth - w - pad);
    const maxY = Math.max(pad, window.innerHeight - h - pad);
    return {
      x: Math.round(Math.min(Math.max(pad, x), maxX)),
      y: Math.round(Math.min(Math.max(pad, y), maxY)),
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = window.localStorage.getItem("samadhan_chat_btn_pos");
      if (saved) {
        const parsed = JSON.parse(saved) as { x?: number; y?: number };
        if (typeof parsed.x === "number" && typeof parsed.y === "number") {
          setBtnPos(clampBtnPos(parsed.x, parsed.y));
        }
      }
    } catch {
      // ignore invalid stored coordinates
    }
    const onResize = () => {
      setBtnPos((prev) => {
        if (!prev) return prev;
        const rect = launcherRef.current?.getBoundingClientRect();
        return clampBtnPos(prev.x, prev.y, rect?.width || 52, rect?.height || 52);
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [clampBtnPos]);

  const isPortalRoute =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/staff") ||
    pathname.startsWith("/field-staff");
  const isStaffUser = Boolean(sessionInfo?.isAuthenticated && sessionInfo.role !== "CITIZEN");
  const isCitizenAuth = Boolean(sessionInfo?.isAuthenticated && sessionInfo.role === "CITIZEN");

  const fetchChatMeta = useCallback(async () => {
    try {
      const res = await fetch("/api/chat", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.session) setSessionInfo(data.session);
      setUnreadCount(Number(data?.unreadCount ?? 0));
      setClarifications(Array.isArray(data?.openClarifications) ? data.openClarifications : []);
    } catch {
      // ignore transient errors
    }
  }, []);

  const fetchTeamChat = useCallback(async () => {
    if (!isStaffUser) return;
    setLoadingComms(true);
    try {
      const [inboxRes, sentRes, recRes] = await Promise.all([
        fetch("/api/communications?box=inbox", { cache: "no-store" }),
        fetch("/api/communications?box=sent", { cache: "no-store" }),
        fetch("/api/comms/recipients?mode=chat", { cache: "no-store" }),
      ]);
      const inboxData = inboxRes.ok ? await inboxRes.json() : { items: [] };
      const sentData = sentRes.ok ? await sentRes.json() : { items: [] };
      const recData = recRes.ok ? await recRes.json() : { recipients: [] };

      const combined = [...(inboxData.items ?? []), ...(sentData.items ?? [])] as CommItem[];
      const deduped = Array.from(
        new Map(combined.map((item) => [item.comm_id, item])).values()
      ).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
      setComms(deduped.slice(0, 20));

      const recList = (recData.recipients ?? []) as RecipientOption[];
      setRecipients(recList);
      setSelectedRecipientId((prev) => prev || recList[0]?.user_id || "");
    } catch {
      // ignore
    } finally {
      setLoadingComms(false);
    }
  }, [isStaffUser]);

  useEffect(() => {
    void fetchChatMeta();
  }, [pathname, fetchChatMeta]);

  useEffect(() => {
    if (open) {
      void fetchChatMeta();
      if (activeTab === "messages" && isStaffUser) {
        void fetchTeamChat();
      }
    }
  }, [open, activeTab, isStaffUser, fetchChatMeta, fetchTeamChat]);

  useEffect(() => {
    const nowTime = formatChatTime();
    setMessages((prev) => {
      if (prev.length === 0) {
        return [
          {
            id: "welcome",
            sender: "bot",
            text: welcomeTextForRole(lang, sessionInfo),
            timestamp: nowTime,
          },
        ];
      }
      if (prev.length === 1 && prev[0]?.id === "welcome") {
        return [
          {
            id: "welcome",
            sender: "bot",
            text: welcomeTextForRole(lang, sessionInfo),
            timestamp: prev[0].timestamp || nowTime,
          },
        ];
      }
      return prev;
    });
  }, [lang, sessionInfo]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    setVoiceSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
  }, [messages, sending, open, activeTab]);

  if (pathname === "/change-password") {
    return null;
  }

  function resetChat() {
    setActiveTab("assistant");
    setMessages([
      {
        id: "welcome",
        sender: "bot",
        text: welcomeTextForRole(lang, sessionInfo),
        timestamp: formatChatTime(),
      },
    ]);
  }

  function startGuidedTopic(topic: NonNullable<QuickCardDef["guided"]>, label: string) {
    const nowTime = formatChatTime();
    let botText = "";
    let followUps: FollowUpOption[] = [];

    if (topic === "water") {
      botText = localizedText(
        lang,
        "Sure! Tell me about your water issue and your Nanded taluka or area — or tap a common issue below:",
        "ज़रूर! नांदेड़ में अपनी जल समस्या और क्षेत्र/तालुका बताएं — या नीचे से विकल्प चुनें:",
        "नक्कीच! नांदेडमधील तुमची पाणी समस्या आणि तालुका/परिसर सांगा — किंवा खालील पर्याय निवडा:"
      );
      followUps = [
        {
          label: localizedText(lang, "Pipeline leaking", "पाइप लीकेज", "पाईप गळती"),
          prompt: "Water pipeline leaking near main road in Nanded",
        },
        {
          label: localizedText(lang, "No water supply", "पानी नहीं आ रहा", "पाणी पुरवठा बंद"),
          prompt: "No drinking water supply for 3 days in Vazirabad Nanded",
        },
        {
          label: localizedText(lang, "Contaminated water", "गंदा पानी", "दूषित पाणी"),
          prompt: "Contaminated muddy tap water supply in Nanded",
        },
      ];
    } else if (topic === "complaint") {
      botText = localizedText(
        lang,
        "Describe what happened and your locality in Nanded. I'll match the right department and pre-fill the complaint form for you:",
        "नांदेड़ में अपनी समस्या और क्षेत्र का नाम लिखें। मैं सही विभाग चुनकर फॉर्म ऑटो-फ़िल कर दूँगा:",
        "नांदेडमधील तुमची समस्या आणि परिसर लिहा. मी योग्य विभाग निवडून तक्रार फॉर्म ऑटो-फिल करीन:"
      );
      followUps = [
        {
          label: localizedText(lang, "Road pothole", "सड़क पर गड्ढा", "रस्त्यावर खड्डा"),
          prompt: "Large pothole causing traffic danger in Vazirabad Nanded",
        },
        {
          label: localizedText(lang, "Street light off", "स्ट्रीट लाइट बंद", "पथदिवा बंद"),
          prompt: "Street light not working on station road Nanded",
        },
        {
          label: localizedText(lang, "Garbage overflow", "कचरा संग्रहण", "कचरा साचला आहे"),
          prompt: "Garbage not collected in Shivaji Nagar Nanded",
        },
      ];
    } else if (topic === "track") {
      if (!sessionInfo?.isAuthenticated) {
        botText = localizedText(
          lang,
          "For citizen privacy and security, please sign in first so you can securely track complaints submitted from your own account.",
          "नागरिक गोपनीयता और सुरक्षा के लिए कृपया पहले लॉगिन करें ताकि आप केवल अपने खाते से दर्ज शिकायतें ट्रैक कर सकें।",
          "नागरिक गोपनीयता आणि सुरक्षिततेसाठी कृपया आधी लॉगिन करा जेणेकरून तुम्ही फक्त तुमच्या खात्यातून नोंदवलेल्या तक्रारी ट्रॅक करू शकाल."
        );
        followUps = [
          {
            label: localizedText(lang, "Sign In to Track →", "लॉगिन करें →", "लॉगिन करा →"),
            href: "/login",
          },
        ];
      } else {
        botText = localizedText(
          lang,
          "Enter your own Grievance ID (format: GRV-XXXXX) below, or tap below to list your submitted complaints:",
          "नीचे अपनी शिकायत आईडी (जैसे GRV-XXXXX) लिखें, या अपनी दर्ज शिकायतें देखने के लिए क्लिक करें:",
          "खाली तुमचा तक्रार आयडी (उदा. GRV-XXXXX) टाइप करा, किंवा तुमच्या तक्रारी पाहण्यासाठी खाली क्लिक करा:"
        );
        followUps = [
          {
            label: localizedText(lang, "Show my complaints", "मेरी शिकायतें दिखाएं", "माझ्या तक्रारी दाखवा"),
            prompt: "Show my complaints",
          },
        ];
      }
    } else if (topic === "staff_track") {
      botText = "Type or paste a scoped Grievance ID (GRV-XXXXX) or assigned Field Task ID (TSK-...) below:";
      followUps = [];
    } else {
      botText = localizedText(
        lang,
        "I can share all 28 Nanded Civic Departments, our 16 Nanded talukas, or help with password recovery:",
        "आप नांदेड़ के २८ विभाग, सभी १६ तालुकों की सूची, या पासवर्ड रीसेट की जानकारी देख सकते हैं:",
        "तुम्ही नांदेडमधील २८ विभाग, सर्व १६ तालुके किंवा पासवर्ड रीसेटबद्दल माहिती पाहू शकता:"
      );
      followUps = sessionInfo?.isAuthenticated
        ? [
            {
              label: localizedText(lang, "How to Report Complaint", "शिकायत कैसे दर्ज करें", "तक्रार कशी नोंदवावी"),
              prompt: "How to file a complaint step by step",
            },
            ...(isCitizenAuth
              ? [
                  {
                    label: localizedText(lang, "Show my complaints", "मेरी शिकायतें दिखाएं", "माझ्या तक्रारी दाखवा"),
                    prompt: "Show my complaints",
                  },
                ]
              : []),
            {
              label: localizedText(lang, "28 Departments", "२८ विभाग देखें", "२८ विभाग पहा"),
              prompt: "List all 28 departments",
            },
            {
              label: localizedText(lang, "16 Nanded Talukas", "१६ नांदेड़ तालुके", "१६ नांदेड तालुके"),
              prompt: "List talukas in Nanded",
            },
          ]
        : [
            {
              label: localizedText(lang, "How to Create Account", "नया खाता कैसे बनाएं", "नवीन खाते कसे तयार करावे"),
              prompt: "How to create a citizen account",
            },
            {
              label: localizedText(lang, "How to Login", "लॉगिन प्रक्रिया", "लॉगिन प्रक्रिया"),
              prompt: "How do I login step by step",
            },
            {
              label: localizedText(lang, "28 Departments", "२८ विभाग देखें", "२८ विभाग पहा"),
              prompt: "List all 28 departments",
            },
            {
              label: localizedText(lang, "16 Nanded Talukas", "१६ नांदेड़ तालुके", "१६ नांदेड तालुके"),
              prompt: "List talukas in Nanded",
            },
            {
              label: localizedText(lang, "Forgot Password?", "पासवर्ड रीसेट?", "पासवर्ड विसरलात?"),
              prompt: "Forgot password help",
            },
          ];
    }

    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, sender: "user", text: label, timestamp: nowTime },
      { id: `b-${Date.now() + 1}`, sender: "bot", text: botText, timestamp: nowTime, followUps },
    ]);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }

  function handleQuickCardClick(card: QuickCardDef) {
    if (card.switchTab === "messages") {
      setActiveTab("messages");
      return;
    }
    if (card.guided) {
      startGuidedTopic(card.guided, card.title);
      return;
    }
    if (card.prompt) {
      void sendAssistantMessage(card.prompt);
    }
  }

  async function sendAssistantMessage(rawText?: string) {
    const text = (rawText ?? input).trim();
    if (!text || sending) return;

    if (!rawText) setInput("");
    const historySnapshot = messages
      .filter((m) => m.id !== "welcome" && m.text.trim())
      .slice(-6)
      .map((m) => ({ sender: m.sender, text: m.text }));

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: "user",
      text,
      timestamp: formatChatTime(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setSending(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, lang, history: historySnapshot }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `b-${Date.now()}`,
            sender: "bot",
            text: data.error ?? "Unable to process request right now.",
            timestamp: formatChatTime(),
          },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: "bot",
          text: String(data.reply ?? ""),
          timestamp: formatChatTime(),
          card: data.card ?? null,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: "bot",
          text: "Network error while contacting SamadhanSetu Assistant.",
          timestamp: formatChatTime(),
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  function toggleVoice() {
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = lang === "hi" ? "hi-IN" : lang === "mr" ? "mr-IN" : "en-IN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript?.trim();
      if (spoken) {
        setInput((prev) => (prev ? `${prev} ${spoken}` : spoken));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  async function submitClarificationReply(item: ClarificationItem) {
    const responseText = (replyDrafts[item.request_id] ?? "").trim();
    if (!responseText || replyBusyId) return;
    setReplyBusyId(item.request_id);
    setReplyNotice(null);
    try {
      const res = await fetch(`/api/grievances/${encodeURIComponent(item.grievance_id)}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: item.request_id, responseText }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setReplyNotice(data.error ?? "Failed to send clarification reply.");
        return;
      }
      setReplyDrafts((prev) => ({ ...prev, [item.request_id]: "" }));
      setReplyNotice(`Reply sent for ${item.grievance_id}.`);
      await fetchChatMeta();
    } catch {
      setReplyNotice("Network error sending reply.");
    } finally {
      setReplyBusyId(null);
    }
  }

  async function sendTeamMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRecipientId || !teamBody.trim() || teamBusy) return;
    setTeamBusy(true);
    setTeamNotice(null);
    try {
      const res = await fetch("/api/communications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commType: "DIRECT",
          recipientUserId: selectedRecipientId,
          subject: "Quick Chat Message",
          body: teamBody.trim(),
          departmentId: sessionInfo?.departmentIds?.[0] || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTeamNotice(data.error ?? "Unable to send team message.");
        return;
      }
      setTeamBody("");
      setTeamNotice("Message sent.");
      await fetchTeamChat();
      await fetchChatMeta();
    } catch {
      setTeamNotice("Network error sending message.");
    } finally {
      setTeamBusy(false);
    }
  }

  function renderQuickCardIcon(icon: QuickCardDef["icon"]) {
    if (icon === "water") return <Droplets className="w-4 h-4 text-[#EA580C]" aria-hidden="true" />;
    if (icon === "complaint") return <AlertCircle className="w-4 h-4 text-[#EA580C]" aria-hidden="true" />;
    if (icon === "track") return <Search className="w-4 h-4 text-[#EA580C]" aria-hidden="true" />;
    if (icon === "queue") return <ClipboardList className="w-4 h-4 text-[#173B5E]" aria-hidden="true" />;
    if (icon === "team") return <Users className="w-4 h-4 text-[#173B5E]" aria-hidden="true" />;
    return <Building2 className="w-4 h-4 text-[#EA580C]" aria-hidden="true" />;
  }

  const quickCards = getQuickCards(lang, isStaffUser, sessionInfo?.role);
  const accentBg = isPortalRoute ? "bg-[#173B5E] hover:bg-[#102D49]" : "bg-[#C24A18] hover:bg-[#A63D12]";
  const headerGradient = isPortalRoute
    ? "bg-gradient-to-r from-[#173B5E] to-[#1D4E7A]"
    : "bg-gradient-to-r from-[#EA580C] to-[#C24A18]";
  const subtitleLabel = isStaffUser && sessionInfo
    ? ROLE_SUBTITLE_MAP[sessionInfo.role] ?? "SamadhanSetu Assistant"
    : localizedText(
        lang,
        "Nanded Civic Assistant",
        "नांदेड़ नागरिक सहायता मित्र",
        "नांदेड तक्रार निवारण मित्र"
      );
  const hasConversation = messages.length > 1;

  function handleLauncherPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture is unsupported
    }
    dragMovedRef.current = false;
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origLeft: rect.left,
      origTop: rect.top,
      width: rect.width,
      height: rect.height,
    };
  }

  function handleLauncherPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    const st = dragStateRef.current;
    if (!st || e.pointerId !== st.pointerId) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (!dragMovedRef.current && Math.hypot(dx, dy) > 5) {
      dragMovedRef.current = true;
      setDragging(true);
    }
    if (dragMovedRef.current) {
      setBtnPos(clampBtnPos(st.origLeft + dx, st.origTop + dy, st.width, st.height));
    }
  }

  function handleLauncherPointerUp(e: React.PointerEvent<HTMLButtonElement>) {
    const st = dragStateRef.current;
    if (!st || e.pointerId !== st.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    if (dragMovedRef.current) {
      const dx = e.clientX - st.startX;
      const dy = e.clientY - st.startY;
      const finalPos = clampBtnPos(st.origLeft + dx, st.origTop + dy, st.width, st.height);
      setBtnPos(finalPos);
      try {
        window.localStorage.setItem("samadhan_chat_btn_pos", JSON.stringify(finalPos));
      } catch {
        // ignore storage quota
      }
    }
    dragStateRef.current = null;
    setDragging(false);
  }

  function handleLauncherClick() {
    if (dragMovedRef.current) {
      dragMovedRef.current = false;
      return;
    }
    setOpen(true);
  }

  const openCornerClass = (() => {
    if (!btnPos || typeof window === "undefined") {
      return "bottom-4 right-3 sm:bottom-5 sm:right-5";
    }
    const horiz = btnPos.x < window.innerWidth / 2 - 40 ? "left-3 sm:left-5" : "right-3 sm:right-5";
    const vert = btnPos.y < window.innerHeight / 2 - 60 ? "top-4 sm:top-5" : "bottom-4 sm:bottom-5";
    return `${vert} ${horiz}`;
  })();

  return (
    <div
      data-testid="samadhan-chat-widget"
      style={!open && btnPos ? { left: `${btnPos.x}px`, top: `${btnPos.y}px` } : undefined}
      className={`fixed z-50 font-sans ${!open && btnPos ? "" : open ? openCornerClass : "bottom-4 right-3 sm:bottom-5 sm:right-5"}`}
    >
      {!open ? (
        <button
          ref={launcherRef}
          type="button"
          onPointerDown={handleLauncherPointerDown}
          onPointerMove={handleLauncherPointerMove}
          onPointerUp={handleLauncherPointerUp}
          onPointerCancel={handleLauncherPointerUp}
          onClick={handleLauncherClick}
          title="SamadhanSetu AI — Drag anywhere or click to open"
          aria-label="Open SamadhanSetu Chat Assistant"
          className={`group ${dragging ? "cursor-grabbing scale-105" : "cursor-grab"} touch-none select-none relative w-12 h-12 p-[2px] rounded-full ${
            isPortalRoute
              ? "bg-gradient-to-br from-[#173B5E] via-[#3B82F6] to-[#173B5E] shadow-[0_8px_22px_rgba(23,59,94,0.28)]"
              : "bg-gradient-to-br from-[#F0B865] via-[#C65325] to-[#173B5E] shadow-[0_8px_22px_rgba(194,74,24,0.26)]"
          } transition-[transform,box-shadow] duration-200 hover:scale-105 hover:shadow-[0_12px_28px_rgba(21,17,14,0.28)] active:scale-95`}
        >
          <span className="w-full h-full rounded-full bg-[#FFFDFB] flex items-center justify-center overflow-hidden">
            <SamadhanAiLogo className="w-full h-full" />
          </span>

          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#C24A18] text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums ring-2 ring-white shadow-xs">
              {formatLocalizedNumber(unreadCount, lang)}
            </span>
          )}
        </button>
      ) : (
        <section
          role="dialog"
          aria-label="SamadhanSetu Role-Aware Chat Box"
          className="w-[calc(100vw-1.5rem)] sm:w-[416px] h-[min(630px,calc(100vh-4rem))] rounded-2xl bg-white border border-[#E5D6C6] shadow-[0_24px_60px_rgba(21,17,14,0.26)] flex flex-col overflow-hidden text-[#15110E]"
        >
          {/* Crisp Municipal-Mitra Brand Header */}
          <div className={`${headerGradient} text-white px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0`}>
            <div className="flex items-center gap-2.5 min-w-0">
              <SamadhanAiLogo className="w-9 h-9 shrink-0 drop-shadow-xs" />
              <div className="min-w-0">
                <p className="text-[14px] sm:text-[15px] font-extrabold tracking-tight leading-tight truncate">
                  {localizedText(lang, "SamadhanSetu AI", "समाधानसेतु AI", "समाधानसेतू AI")}
                </p>
                <p className="text-[11px] text-white/90 font-medium truncate mt-0.5">
                  {subtitleLabel}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {activeTab === "assistant" && (
                <button
                  type="button"
                  onClick={resetChat}
                  title={localizedText(lang, "Reset conversation", "बातचीत रीसेट करें", "संभाषण रीसेट करा")}
                  aria-label={localizedText(lang, "Reset conversation", "बातचीत रीसेट करें", "संभाषण रीसेट करा")}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/20 hover:bg-white/30 border border-white/25 text-[11px] font-semibold text-white transition cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>{localizedText(lang, "Reset", "रीसेट", "रीसेट")}</span>
                </button>
              )}

              {!isStaffUser && (
                <div className="inline-flex rounded-full bg-black/20 p-0.5 text-[10px] font-bold">
                  {(["en", "hi", "mr"] as LangCode[]).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setLang(code)}
                      className={`px-1.5 py-0.5 rounded-full uppercase cursor-pointer transition ${
                        lang === code ? "bg-white text-[#C24A18] shadow-2xs" : "text-white/85 hover:text-white"
                      }`}
                    >
                      {code}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close chat box"
                className="p-1.5 rounded-full text-white/90 hover:text-white hover:bg-white/20 cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Authenticated Role Tabs */}
          {(isCitizenAuth || isStaffUser) && (
            <div className="grid grid-cols-2 bg-[#FFF7F2] border-b border-[#EFE3D8] p-1 gap-1 text-xs font-semibold shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab("assistant")}
                className={`py-1.5 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                  activeTab === "assistant"
                    ? "bg-white text-[#15110E] shadow-2xs border border-[#E5D6C6]"
                    : "text-[#6B615A] hover:text-[#15110E]"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>AI Assistant</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("messages")}
                className={`py-1.5 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                  activeTab === "messages"
                    ? "bg-white text-[#15110E] shadow-2xs border border-[#E5D6C6]"
                    : "text-[#6B615A] hover:text-[#15110E]"
                }`}
              >
                <Users className="w-3.5 h-3.5 text-[#173B5E]" />
                <span>{isStaffUser ? "Team Chat" : "Case Replies"}</span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#EA580C] text-white text-[10px] tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>
            </div>
          )}

          {/* TAB 1: Conversational AI Talks */}
          {activeTab === "assistant" ? (
            <>
              <div
                ref={scrollContainerRef}
                className="flex-1 overflow-y-auto px-3.5 py-3.5 space-y-3.5 bg-[#FCFAF8]"
              >
                {/* 2x2 Quick Service Cards on initial view (matches Civic Mitra layout) */}
                {!hasConversation && (
                  <div className="grid grid-cols-2 gap-2.5">
                    {quickCards.map((card) => (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => handleQuickCardClick(card)}
                        className="group text-left rounded-2xl bg-white border border-[#ECE4DC] hover:border-[#EA580C]/50 p-2.5 shadow-[0_2px_8px_rgba(21,17,14,0.04)] hover:shadow-sm transition flex items-start gap-2.5 cursor-pointer"
                      >
                        <span
                          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                            isStaffUser && (card.icon === "queue" || card.icon === "team")
                              ? "bg-[#EFF6FF]"
                              : "bg-[#FFF3E8]"
                          }`}
                        >
                          {renderQuickCardIcon(card.icon)}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[12px] font-bold text-[#15110E] group-hover:text-[#C24A18] leading-snug">
                            {card.title}
                          </p>
                          <p className="text-[10.5px] text-[#6B615A] leading-tight mt-0.5 line-clamp-2">
                            {card.subtitle}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* Talk Bubbles with Timestamps */}
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.sender === "user" ? "items-end" : "items-start"} gap-2`}
                  >
                    {m.text && (
                      <div className={`flex flex-col ${m.sender === "user" ? "items-end" : "items-start"} max-w-[88%]`}>
                        <div
                          className={`rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-line shadow-[0_2px_10px_rgba(21,17,14,0.05)] ${
                            m.sender === "user"
                              ? `${isPortalRoute ? "bg-[#173B5E]" : "bg-[#EA580C]"} text-white rounded-br-sm`
                              : "bg-[#F4F2F0] border border-[#E8E2DC] text-[#15110E] rounded-bl-sm"
                          }`}
                        >
                          <p>{toLocalizedDigits(m.text, lang)}</p>
                          {m.sender === "bot" && m.timestamp && (
                            <p className="text-[10px] text-[#7A7068] mt-1.5 font-medium">
                              {toLocalizedDigits(m.timestamp, lang)}
                            </p>
                          )}
                        </div>
                        {m.sender === "user" && m.timestamp && (
                          <span className="text-[10px] text-[#7A7068] mt-1 px-1">
                            {toLocalizedDigits(m.timestamp, lang)}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Guided conversational follow-up pills */}
                    {m.sender === "bot" && m.followUps && m.followUps.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {m.followUps.map((f) =>
                          f.href ? (
                            <Link
                              key={f.label}
                              href={f.href}
                              onClick={() => setOpen(false)}
                              className={`px-3.5 py-1.5 rounded-full ${accentBg} text-white text-[11.5px] font-semibold cursor-pointer transition shadow-2xs inline-flex items-center gap-1`}
                            >
                              <span>{f.label}</span>
                            </Link>
                          ) : (
                            <button
                              key={f.label}
                              type="button"
                              onClick={() => f.prompt && void sendAssistantMessage(f.prompt)}
                              className="px-3 py-1.5 rounded-full bg-white border border-[#E5D6C6] hover:border-[#EA580C] hover:text-[#C24A18] text-[11.5px] font-semibold text-[#2B2420] cursor-pointer transition shadow-2xs"
                            >
                              {f.label}
                            </button>
                          )
                        )}
                      </div>
                    )}

                    {/* Structured Triage / Tracking / Stats Card */}
                    {m.card && (
                      <div className="w-full max-w-[94%] rounded-2xl bg-white border border-[#E5D6C6] p-3.5 shadow-xs space-y-2.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-bold text-[#15110E] leading-snug">{m.card.title}</p>
                            {m.card.subtitle && (
                              <p className="text-[11px] text-[#6B615A] mt-0.5">{m.card.subtitle}</p>
                            )}
                          </div>
                          {m.card.badge && (
                            <span className="px-2 py-0.5 rounded-full bg-[#FFF3E8] text-[#C24A18] border border-[#F5C6A5] text-[10px] font-bold shrink-0">
                              {m.card.badge}
                            </span>
                          )}
                        </div>

                        {m.card.fields && m.card.fields.length > 0 && (
                          <div className="space-y-1 pt-2 border-t border-[#F3E8DC] text-[11px]">
                            {m.card.fields.map((f) => (
                              <div key={f.label} className="flex items-start justify-between gap-2">
                                <span className="text-[#6B615A] shrink-0">{f.label}:</span>
                                <span className="font-semibold text-[#15110E] text-right">{f.value}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {m.card.links && m.card.links.length > 0 && (
                          <div className="flex flex-col gap-1.5 pt-1">
                            {m.card.links.map((lnk) => (
                              <Link
                                key={lnk.href + lnk.label}
                                href={lnk.href}
                                onClick={() => setOpen(false)}
                                className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition ${
                                  lnk.primary
                                    ? `${accentBg} text-white shadow-2xs`
                                    : "bg-[#FAF4EC] border border-[#E5D6C6] text-[#15110E] hover:border-[#EA580C]"
                                }`}
                              >
                                <span>{lnk.label}</span>
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}

                {sending && (
                  <div className="inline-flex items-center gap-2 rounded-2xl bg-[#F4F2F0] border border-[#E8E2DC] px-3.5 py-2 text-xs text-[#6B615A]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#EA580C]" />
                    <span>
                      {localizedText(lang, "Typing...", "लिख रहा है...", "लिहीत आहे...")}
                    </span>
                  </div>
                )}
              </div>

              {/* Disclaimer + Pill Input Bar (matching NMC Smart Mitra footer) */}
              <div className="border-t border-[#EAE2DA] bg-white px-3.5 pt-2 pb-3 space-y-2.5 shrink-0">
                <p className="text-[10px] leading-snug text-[#736961]">
                  <strong className="font-semibold text-[#4D443D]">
                    {localizedText(lang, "Disclaimer:", "अस्वीकरण:", "सूचना:")}
                  </strong>{" "}
                  {localizedText(
                    lang,
                    "SamadhanSetu AI is an AI-based civic assistant. Please verify official case actions on the portal.",
                    "समाधानसेतु AI एक AI-आधारित सहायक है। आधिकारिक कार्रवाई की पुष्टि पोर्टल पर करें।",
                    "समाधानसेतू AI हा AI-आधारित सहाय्यक आहे. अधिकृत कार्यवाहीची खात्री पोर्टलवर करा."
                  )}
                </p>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sendAssistantMessage();
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    ref={inputRef}
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={localizedText(
                      lang,
                      "Type your message...",
                      "अपना संदेश लिखें...",
                      "तुमचा संदेश टाइप करा..."
                    )}
                    className={`flex-1 h-10 px-4 rounded-full border-2 ${
                      isPortalRoute ? "border-[#173B5E]" : "border-[#EA580C]"
                    } bg-white focus:outline-none text-xs sm:text-[13px] text-[#15110E] placeholder:text-[#8E847C]`}
                  />

                  {voiceSupported && (
                    <button
                      type="button"
                      onClick={toggleVoice}
                      aria-label={listening ? "Stop voice input" : "Start voice input"}
                      title={listening ? "Stop listening" : "Speak in EN / HI / MR"}
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 cursor-pointer transition ${
                        listening
                          ? "bg-rose-600 text-white animate-pulse"
                          : "bg-[#F59E0B] hover:bg-[#D97706] text-white"
                      }`}
                    >
                      {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={sending || !input.trim()}
                    aria-label="Send message"
                    className={`w-10 h-10 rounded-xl ${
                      isPortalRoute
                        ? "bg-[#173B5E] hover:bg-[#102D49]"
                        : "bg-[#EA580C] hover:bg-[#C24A18]"
                    } text-white flex items-center justify-center shrink-0 disabled:opacity-45 cursor-pointer transition`}
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </>
          ) : isCitizenAuth ? (
            /* TAB 2A: Citizen Pending Officer Clarifications */
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#FCFAF8]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#15110E]">
                  Pending Officer Clarifications ({clarifications.length})
                </p>
                <Link
                  href="/citizen?tab=track"
                  onClick={() => setOpen(false)}
                  className="text-[11px] font-semibold text-[#C24A18] hover:underline inline-flex items-center gap-1"
                >
                  <span>My Cases</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>

              {replyNotice && (
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] text-emerald-900">
                  {replyNotice}
                </div>
              )}

              {clarifications.length === 0 ? (
                <div className="rounded-xl bg-white border border-[#E9DDD0] p-5 text-center space-y-2 text-xs text-[#6B615A]">
                  <p className="font-semibold text-[#15110E]">No pending clarification requests</p>
                  <p>When an officer asks for more info on your complaint, you can reply right here.</p>
                </div>
              ) : (
                clarifications.map((item) => (
                  <div
                    key={item.request_id}
                    className="rounded-xl bg-white border border-[#E5D6C6] p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#C24A18]">{item.grievance_id}</span>
                      <span className="text-[10px] text-[#6B615A]">{item.requested_by_name}</span>
                    </div>
                    <p className="text-[#15110E] leading-relaxed">{item.question}</p>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={replyDrafts[item.request_id] ?? ""}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({
                            ...prev,
                            [item.request_id]: e.target.value,
                          }))
                        }
                        placeholder="Type your clarification reply..."
                        className="flex-1 h-8 px-2.5 rounded-lg border border-[#E5D6C6] text-xs focus:border-[#C24A18] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={replyBusyId === item.request_id || !(replyDrafts[item.request_id] ?? "").trim()}
                        onClick={() => void submitClarificationReply(item)}
                        className="h-8 px-3 rounded-lg bg-[#C24A18] text-white text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {replyBusyId === item.request_id ? "..." : "Reply"}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            /* TAB 2B: Staff / Officer / Admin Quick Team Chat */
            <div className="flex-1 flex flex-col min-h-0 bg-[#F8FAFC]">
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#142B4A]">Recent Direct Messages</span>
                  <Link
                    href={sessionInfo?.role === "ADMIN" ? "/admin/communication" : "/staff"}
                    onClick={() => setOpen(false)}
                    className="text-[11px] font-semibold text-[#173B5E] hover:underline"
                  >
                    Open Full Inbox →
                  </Link>
                </div>

                {loadingComms ? (
                  <div className="p-4 text-center text-xs text-[#64748B]">Loading messages...</div>
                ) : comms.length === 0 ? (
                  <div className="rounded-xl bg-white border border-slate-200 p-4 text-center text-xs text-[#64748B]">
                    No direct team messages yet. Send a quick message below.
                  </div>
                ) : (
                  comms.map((c) => {
                    const isMine = c.sender_user_id === sessionInfo?.userId;
                    return (
                      <div
                        key={c.comm_id}
                        className={`rounded-xl border p-2.5 text-xs space-y-1 ${
                          isMine ? "bg-[#EFF6FF] border-blue-200 ml-4" : "bg-white border-slate-200 mr-4"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] text-[#64748B]">
                          <span className="font-bold text-[#142B4A] truncate">
                            {isMine ? `To: ${c.recipient_name || c.recipient_user_id}` : `From: ${c.sender_name}`}
                          </span>
                          <span className="shrink-0">{String(c.created_at).slice(11, 16)}</span>
                        </div>
                        <p className="text-[#172033] leading-snug">{c.body}</p>
                      </div>
                    );
                  })
                )}
              </div>

              <form onSubmit={sendTeamMessage} className="p-2.5 border-t border-slate-200 bg-white space-y-2 shrink-0">
                {teamNotice && <p className="text-[11px] font-medium text-[#173B5E]">{teamNotice}</p>}
                <select
                  aria-label="Select team recipient"
                  value={selectedRecipientId}
                  onChange={(e) => setSelectedRecipientId(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-[#F8FAFC] text-xs text-[#172033] focus:outline-none"
                >
                  {recipients.map((r) => (
                    <option key={r.user_id} value={r.user_id}>
                      {r.full_name} ({r.designation})
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={teamBody}
                    onChange={(e) => setTeamBody(e.target.value)}
                    placeholder="Send quick internal message..."
                    className="flex-1 h-9 px-3 rounded-lg border border-slate-200 bg-[#F8FAFC] focus:bg-white focus:border-[#173B5E] focus:outline-none text-xs"
                  />
                  <button
                    type="submit"
                    disabled={teamBusy || !selectedRecipientId || !teamBody.trim()}
                    aria-label="Send team message"
                    className="w-9 h-9 rounded-lg bg-[#173B5E] hover:bg-[#102D49] text-white flex items-center justify-center shrink-0 disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </form>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
