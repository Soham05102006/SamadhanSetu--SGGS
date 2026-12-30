"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  LifeBuoy,
  Lock,
  LogIn,
  MessageSquareReply,
  Mic,
  RotateCcw,
  Search,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import type { LangCode } from "@/lib/i18n";

interface CitizenGuideSectionProps {
  lang: LangCode;
  isAuthenticated: boolean;
  onSwitchToSubmit: () => void;
  onSwitchToTrack: () => void;
}

interface GuideCopy {
  badge: string;
  title: string;
  subtitle: string;
  cardsHeading: string;
  cardsSub: string;
  cards: Array<{ title: string; points: string[] }>;
  escalationHeading: string;
  escalationSub: string;
  escalationLevels: Array<{ level: string; title: string; desc: string }>;
  faqHeading: string;
  faqSearchPlaceholder: string;
  faqEmpty: string;
  faqs: Array<{ q: string; a: string }>;
  footerCtaTitle: string;
  footerCtaSub: string;
  btnSubmit: string;
  btnTrack: string;
  btnHowItWorks: string;
  btnLogin: string;
  btnSignup: string;
}

const GUIDE_COPY: Record<LangCode, GuideCopy> = {
  en: {
    badge: "Citizen Support & Quick Reference",
    title: "Help & Practical Citizen Guide",
    subtitle:
      "Clear step-by-step help for writing strong complaints, replying to officer queries, protecting sensitive reports, and escalating unresolved cases.",
    cardsHeading: "Practical Action Guides",
    cardsSub: "Follow these tips for faster verification and resolution.",
    cards: [
      {
        title: "Write Clear Complaints + Voice & Files",
        points: [
          "Mention exact landmark, ward/locality, and how long the issue has persisted.",
          "Type or speak in English, Hindi, or Marathi using the microphone button.",
          "Attach clear site photos or PDFs so department officers can verify on site.",
        ],
      },
      {
        title: "Reply to Officer “Needs Info” Requests",
        points: [
          "Open My Complaints & Track whenever status shows Needs Info.",
          "Scroll to the open officer information request and submit your reply.",
          "Your response updates the case audit timeline immediately for review.",
        ],
      },
      {
        title: "Dispute or Reopen Unresolved Cases",
        points: [
          "If a case is marked Resolved or Closed but the problem persists on ground:",
          "Open the case in My Complaints & Track and submit Dispute Decision or Request Reopen.",
          "Disputed cases escalate automatically to a Category Grievance Officer.",
        ],
      },
      {
        title: "Sensitive Cases & Identity Safety",
        points: [
          "Safety-critical or confidential reports mask your identity details automatically.",
          "Sensitive categories bypass automated closure and always route to human officers.",
          "Only your own signed-in citizen account can view or update your private complaints.",
        ],
      },
    ],
    escalationHeading: "3-Level Grievance Escalation Path",
    escalationSub: "How your case moves if extra attention or human review is needed.",
    escalationLevels: [
      {
        level: "Level 1",
        title: "AI Completeness & Policy Gate",
        desc: "Validates language, detects nearby incident clusters, checks SLA targets, and prevents accidental misrouting.",
      },
      {
        level: "Level 2",
        title: "Assigned Department Officer & Field Staff",
        desc: "Reviews evidence, inspects site conditions, sends clarification prompts if needed, and logs field resolution.",
      },
      {
        level: "Level 3",
        title: "Category Grievance Officer Oversight",
        desc: "Handles sensitive, low-confidence, SLA-risk, disputed, and reopened cases with mandatory human accountability.",
      },
    ],
    faqHeading: "Quick Citizen Troubleshooting FAQs",
    faqSearchPlaceholder: "Search help topics (e.g. reopen, voice, sensitive, SLA)...",
    faqEmpty: "No matching help topics found. Try clearing your search.",
    faqs: [
      {
        q: "Why did my complaint ask for more details before submission?",
        a: "Our completeness check flags vague descriptions (missing problem detail or location) before you submit so officers do not have to reject or delay your case.",
      },
      {
        q: "Can I attach images or PDFs after logging in?",
        a: "Yes. On Step 3 of Submit a Complaint, you can upload supporting photos or PDF documents directly alongside your description.",
      },
      {
        q: "Why is Track Complaint hidden from other citizens?",
        a: "For privacy, every complaint is tied to the submitting citizen account. Only you can track, reply to, or dispute your own Grievance IDs.",
      },
      {
        q: "What happens if multiple neighbors report the same streetlight or water leak?",
        a: "Incident Grouping links nearby reports into one cluster for faster department action, while keeping each citizen's individual Grievance ID and updates separate.",
      },
      {
        q: "How do I view the full 6-Agent AI workflow?",
        a: "Open How It Works in the top navigation bar anytime for a visual breakdown of the 4-step journey and all 6 agents.",
      },
    ],
    footerCtaTitle: "Ready to take action on your grievance?",
    footerCtaSub: "Start a new submission or inspect updates on your submitted cases.",
    btnSubmit: "Submit a Complaint",
    btnTrack: "My Complaints & Track",
    btnHowItWorks: "View How It Works",
    btnLogin: "Login",
    btnSignup: "Create Citizen Account",
  },
  hi: {
    badge: "नागरिक सहायता और त्वरित मार्गदर्शिका",
    title: "सहायता एवं व्यावहारिक नागरिक गाइड",
    subtitle:
      "स्पष्ट शिकायत लिखने, अधिकारी प्रश्नों का उत्तर देने, संवेदनशील सुरक्षा समझने और अनसुलझे मामलों को आगे बढ़ाने के लिए आसान निर्देश।",
    cardsHeading: "उपयोगी कार्य मार्गदर्शिका",
    cardsSub: "तेज़ सत्यापन और समाधान के लिए इन चरणों का पालन करें।",
    cards: [
      {
        title: "स्पष्ट शिकायत + आवाज़ और दस्तावेज़ जोड़ें",
        points: [
          "सटीक स्थान, वार्ड/मोहल्ला और समस्या कितने समय से है यह लिखें।",
          "माइक्रोफ़ोन बटन से अंग्रेजी, हिंदी या मराठी में बोलकर या लिखकर दर्ज करें।",
          "अधिकारी की त्वरित जांच के लिए स्पष्ट फ़ोटो या पीडीएफ संलग्न करें।",
        ],
      },
      {
        title: "“Needs Info” अनुरोध का उत्तर दें",
        points: [
          "स्थिति Needs Info दिखने पर मेरी शिकायतें व ट्रैक खोलें।",
          "अधिकारी के खुले जानकारी अनुरोध पर क्लिक करके उत्तर सबमिट करें।",
          "आपका उत्तर तुरंत ऑडिट टाइमलाइन में जुड़ जाता है।",
        ],
      },
      {
        title: "अनसुलझे मामले पर विवाद या पुनः खोलें",
        points: [
          "यदि मामला Resolved दिखे लेकिन समस्या ज़मीन पर बनी हुई है:",
          "मेरी शिकायतें व ट्रैक में जाकर Dispute Decision या Request Reopen चुनें।",
          "विवादित मामले सीधे श्रेणी शिकायत अधिकारी के पास जाते हैं।",
        ],
      },
      {
        title: "संवेदनशील मामले और पहचान सुरक्षा",
        points: [
          "संवेदनशील श्रेणियों में आपकी व्यक्तिगत पहचान स्वतः छुपाई जाती है।",
          "ऐसे मामले ऑटो-क्लोज़ नहीं होते और अनिवार्य मानव अधिकारी समीक्षा में जाते हैं।",
          "केवल आपका लॉगिन किया गया नागरिक खाता ही आपकी शिकायतें देख सकता है।",
        ],
      },
    ],
    escalationHeading: "3-स्तरीय शिकायत एस्केलेशन प्रक्रिया",
    escalationSub: "अतिरिक्त जांच आवश्यक होने पर मामला कैसे आगे बढ़ता है।",
    escalationLevels: [
      {
        level: "स्तर 1",
        title: "एआई पूर्णता व नीति जांच",
        desc: "भाषा समझता है, आस-पास के समान मामले पहचानता है और सही विभाग चुनने में मदद करता है।",
      },
      {
        level: "स्तर 2",
        title: "विभागीय अधिकारी व फ़ील्ड स्टाफ",
        desc: "दस्तावेज़ व स्थल जांच करता है, आवश्यकता होने पर प्रश्न पूछता है और समाधान दर्ज करता है।",
      },
      {
        level: "स्तर 3",
        title: "श्रेणी शिकायत अधिकारी निगरानी",
        desc: "संवेदनशील, SLA-जोखिम, विवादित और पुनः खोले गए मामलों की अनिवार्य मानवीय समीक्षा।",
      },
    ],
    faqHeading: "त्वरित सहायता प्रश्न (FAQs)",
    faqSearchPlaceholder: "विषय खोजें (जैसे reopen, voice, sensitive, SLA)...",
    faqEmpty: "कोई मिलता-जुलता विषय नहीं मिला। खोज शब्द बदलकर देखें।",
    faqs: [
      {
        q: "सबमिट करने से पहले सिस्टम ने अधिक विवरण क्यों मांगा?",
        a: "अधूरी या बिना स्थान वाली शिकायत को पहले ही स्पष्ट करने के लिए जांच चेतावनी देती है ताकि अधिकारी स्तर पर देरी न हो।",
      },
      {
        q: "क्या मैं लॉगिन के बाद फ़ोटो या पीडीएफ जोड़ सकता हूँ?",
        a: "हाँ। शिकायत दर्ज करने के चरण 3 में आप फ़ोटो और पीडीएफ सीधे अपलोड कर सकते हैं।",
      },
      {
        q: "अन्य नागरिक मेरी शिकायत ट्रैक क्यों नहीं कर सकते?",
        a: "गोपनीयता के लिए प्रत्येक शिकायत केवल आपके नागरिक खाते से जुड़ी होती है। केवल आप ही अपनी शिकायत ट्रैक या अपडेट कर सकते हैं।",
      },
      {
        q: "यदि कई पड़ोसी एक ही पानी या स्ट्रीटलाइट समस्या की रिपोर्ट करें तो क्या होता है?",
        a: "घटना समूह उन्हें एक साथ जोड़ता है ताकि विभाग जल्दी कार्रवाई करे, जबकि हर नागरिक की शिकायत आईडी अलग सुरक्षित रहती है।",
      },
      {
        q: "पूरा 6-एजेंट एआई वर्कफ़्लो कहाँ देख सकते हैं?",
        a: "ऊपर नेविगेशन बार में 'कार्यप्रणाली' (How It Works) खोलकर आप 4-चरण और 6-एजेंट विवरण देख सकते हैं।",
      },
    ],
    footerCtaTitle: "क्या आप अपनी शिकायत पर कार्रवाई करना चाहते हैं?",
    footerCtaSub: "नई शिकायत दर्ज करें या अपने दर्ज मामलों की स्थिति देखें।",
    btnSubmit: "शिकायत दर्ज करें",
    btnTrack: "मेरी शिकायतें व ट्रैक",
    btnHowItWorks: "कार्यप्रणाली देखें",
    btnLogin: "लॉगिन",
    btnSignup: "नागरिक खाता बनाएँ",
  },
  mr: {
    badge: "नागरिक सहाय्य व त्वरित मार्गदर्शक",
    title: "मदत व व्यावहारिक नागरिक मार्गदर्शक",
    subtitle:
      "स्पष्ट तक्रार नोंदवण्यासाठी, अधिकारी प्रश्नांना उत्तर देण्यासाठी, संवेदनशील संरक्षण समजून घेण्यासाठी आणि न सुटलेली प्रकरणे पुढे नेण्यासाठी सोप्या सूचना.",
    cardsHeading: "उपयुक्त कृती मार्गदर्शक",
    cardsSub: "जलद पडताळणी आणि निवारणासाठी या टिप्स फॉलो करा.",
    cards: [
      {
        title: "स्पष्ट तक्रार + आवाज व कागदपत्रे जोडा",
        points: [
          "नेमके ठिकाण, प्रभाग/परिसर आणि समस्या किती दिवसांपासून आहे ते लिहा.",
          "मायक्रोफोन बटणाने इंग्रजी, हिंदी किंवा मराठीत बोलून किंवा लिहून नोंदवा.",
          "अधिकाऱ्यांच्या जलद पाहणीसाठी स्पष्ट फोटो किंवा पीडीएफ जोडा.",
        ],
      },
      {
        title: "“अधिक माहिती हवी” (Needs Info) विनंतीला उत्तर द्या",
        points: [
          "स्थिती 'अधिक माहिती हवी' दिसताच माझी तक्रार व ट्रॅक उघडा.",
          "अधिकाऱ्याच्या माहिती विनंतीखाली तुमचे उत्तर सबमिट करा.",
          "तुमचे उत्तर लगेच केस ऑडिट टाइमलाइनवर नोंदवले जाते.",
        ],
      },
      {
        title: "न सुटलेले प्रकरण पुन्हा उघडा / वाद नोंदवा",
        points: [
          "प्रकरण 'निराकरण झाले' दाखवत असेल पण समस्या प्रत्यक्षात कायम असेल तर:",
          "माझी तक्रार व ट्रॅकमध्ये जाऊन 'निर्णयावर वाद नोंदवा' किंवा 'पुन्हा उघडण्याची विनंती करा' वापरा.",
          "वादग्रस्त प्रकरणे थेट श्रेणी तक्रार अधिकाऱ्याकडे जातात.",
        ],
      },
      {
        title: "संवेदनशील तक्रारी व ओळख सुरक्षा",
        points: [
          "संवेदनशील श्रेणींमध्ये तुमची वैयक्तिक ओळख आपोआप लपवली जाते.",
          "अशी प्रकरणे आपोआप बंद होत नाहीत आणि मानवी अधिकाऱ्यांकडून तपासली जातात.",
          "फक्त तुमच्या लॉगिन केलेल्या नागरिक खात्यातूनच तुमच्या तक्रारी दिसतात.",
        ],
      },
    ],
    escalationHeading: "३-स्तरीय तक्रार एस्केलेशन मार्ग",
    escalationSub: "अधिक तपासणी आवश्यक असल्यास तक्रार पुढे कशी जाते.",
    escalationLevels: [
      {
        level: "स्तर १",
        title: "AI पूर्णता व धोरण तपासणी",
        desc: "भाषा समजते, जवळच्या समान तक्रारी ओळखते आणि अचूक विभाग सुचवते.",
      },
      {
        level: "स्तर २",
        title: "विभागीय अधिकारी व क्षेत्रीय कर्मचारी",
        desc: "पुराव्याची तपासणी करतात, गरज भासल्यास अधिक माहिती विचारतात आणि निवारण नोंदवतात.",
      },
      {
        level: "स्तर ३",
        title: "श्रेणी तक्रार अधिकारी देखरेख",
        desc: "संवेदनशील, SLA धोका, वादग्रस्त आणि पुन्हा उघडलेल्या प्रकरणांची अनिवार्य मानवी तपासणी.",
      },
    ],
    faqHeading: "त्वरित मदत प्रश्न (नेहमी विचारले जाणारे प्रश्न)",
    faqSearchPlaceholder: "मदत विषय शोधा (उदा. पुन्हा उघडा, आवाज, संवेदनशील, एसएलए)...",
    faqEmpty: "जुळणारे मदत विषय सापडले नाहीत. शोध शब्द बदलून पहा.",
    faqs: [
      {
        q: "सबमिट करण्यापूर्वी प्रणालीने अधिक माहिती का मागितली?",
        a: "अधिकाऱ्यांकडे अपूर्ण तक्रार जाऊ नये आणि विलंब टळावा म्हणून अपुरी माहिती आधीच दर्शवली जाते.",
      },
      {
        q: "लॉगिन केल्यानंतर मी फोटो किंवा पीडीएफ जोडू शकतो का?",
        a: "होय. तक्रार नोंदवण्याच्या टप्पा ३ मध्ये तुम्ही थेट फोटो किंवा पीडीएफ अपलोड करू शकता.",
      },
      {
        q: "इतर नागरिक माझी तक्रार का पाहू शकत नाहीत?",
        a: "गोपनीयतेसाठी प्रत्येक तक्रार फक्त तुमच्या नागरिक खात्याशी जोडलेली असते. फक्त तुम्हीच तुमची तक्रार ट्रॅक करू शकता.",
      },
      {
        q: "अनेक नागरिकांनी एकाच समस्येची तक्रार केली तर काय होते?",
        a: "घटना गट यंत्रणा जवळच्या तक्रारी एकत्रित करते, परंतु प्रत्येक नागरिकाचा स्वतंत्र तक्रार आयडी सुरक्षित राहतो.",
      },
      {
        q: "संपूर्ण ६-एजंट AI कार्यपद्धती कुठे पाहता येईल?",
        a: "वरच्या नेव्हिगेशन बारमधील 'कार्यपद्धती' (How It Works) उघडून तुम्ही ४-टप्पे आणि ६-एजंट माहिती पाहू शकता.",
      },
    ],
    footerCtaTitle: "तुमच्या तक्रारीवर पुढील कृती करायची आहे का?",
    footerCtaSub: "नवीन तक्रार नोंदवा किंवा तुमच्या नोंदवलेल्या तक्रारींची स्थिती पहा.",
    btnSubmit: "तक्रार नोंदवा",
    btnTrack: "माझी तक्रार व ट्रॅक",
    btnHowItWorks: "कार्यपद्धती पहा",
    btnLogin: "लॉगिन",
    btnSignup: "नागरिक खाते तयार करा",
  },
};

export function CitizenGuideSection({
  lang,
  isAuthenticated,
  onSwitchToSubmit,
  onSwitchToTrack,
}: CitizenGuideSectionProps) {
  const copy = GUIDE_COPY[lang];
  const [faqQuery, setFaqQuery] = useState("");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const cardIcons = [Mic, MessageSquareReply, RotateCcw, Lock] as const;

  const filteredFaqs = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    if (!q) return copy.faqs;
    return copy.faqs.filter(
      (item) => item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q)
    );
  }, [copy.faqs, faqQuery]);

  return (
    <div className="space-y-6 animate-fade-slide-up">
      {/* Header Banner */}
      <section className="rounded-[20px] border border-[#E9DDD0] bg-[#FFFDFB] p-6 sm:p-8 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="max-w-2xl space-y-2.5">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FCEEE5] border border-[#E8D7C3] text-[#C24A18] text-xs font-semibold">
            <LifeBuoy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{copy.badge}</span>
          </span>
          <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#15110E] leading-snug">
            {copy.title}
          </h2>
          <p className="text-xs sm:text-sm text-[#6B615A] leading-relaxed">{copy.subtitle}</p>
        </div>

        <Link
          href="/citizen?tab=help"
          className="self-start lg:self-center shrink-0 inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] border border-[#E5D6C6] bg-[#FDF8F3] hover:border-[#C24A18] text-[#15110E] text-xs sm:text-sm font-semibold transition-colors"
        >
          <span>{copy.btnHowItWorks}</span>
          <ArrowRight className="w-4 h-4 text-[#C24A18]" aria-hidden="true" />
        </Link>
      </section>

      {/* Practical Action Cards */}
      <section className="rounded-[20px] border border-[#E9DDD0] bg-[#FFFDFB] p-6 sm:p-7 shadow-2xs space-y-4">
        <div>
          <h3 className="font-serif text-lg sm:text-xl font-bold text-[#15110E]">
            {copy.cardsHeading}
          </h3>
          <p className="text-xs sm:text-sm text-[#6B615A] mt-0.5">{copy.cardsSub}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {copy.cards.map((card, idx) => {
            const Icon = cardIcons[idx] ?? ShieldCheck;
            return (
              <div
                key={card.title}
                className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] p-5 space-y-3"
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-[#FCEEE5] border border-[#E8D7C3] text-[#C24A18] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <h4 className="font-bold text-sm text-[#15110E]">{card.title}</h4>
                </div>
                <ul className="space-y-2 text-xs text-[#4A423B] leading-relaxed">
                  {card.points.map((pt) => (
                    <li key={pt} className="flex items-start gap-2">
                      <CheckCircle2
                        className="w-3.5 h-3.5 text-[#1F7A52] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3-Level Escalation Path */}
      <section className="rounded-[20px] border border-[#E9DDD0] bg-[#FFFDFB] p-6 sm:p-7 shadow-2xs space-y-4">
        <div>
          <h3 className="font-serif text-lg sm:text-xl font-bold text-[#15110E] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#C24A18]" aria-hidden="true" />
            <span>{copy.escalationHeading}</span>
          </h3>
          <p className="text-xs sm:text-sm text-[#6B615A] mt-0.5">{copy.escalationSub}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {copy.escalationLevels.map((lvl) => (
            <div
              key={lvl.level}
              className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] p-4 space-y-2"
            >
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#1B1612] text-[#FDF8F3] text-[11px] font-semibold">
                {lvl.level}
              </span>
              <h4 className="font-bold text-sm text-[#15110E]">{lvl.title}</h4>
              <p className="text-xs text-[#6B615A] leading-relaxed">{lvl.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Searchable Citizen FAQs */}
      <section className="rounded-[20px] border border-[#E9DDD0] bg-[#FFFDFB] p-6 sm:p-7 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="font-serif text-lg font-bold text-[#15110E]">{copy.faqHeading}</h3>
          <div className="relative w-full sm:w-72">
            <Search
              className="w-3.5 h-3.5 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={faqQuery}
              onChange={(e) => {
                setFaqQuery(e.target.value);
                setOpenFaq(0);
              }}
              placeholder={copy.faqSearchPlaceholder}
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-[#E5D6C6] bg-[#FDF8F3] focus:bg-white focus:border-[#C24A18] focus:outline-none text-xs"
            />
          </div>
        </div>

        {filteredFaqs.length === 0 ? (
          <div className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] p-4 text-xs text-[#6B615A]">
            {copy.faqEmpty}
          </div>
        ) : (
          <div className="divide-y divide-[#EFE5DA] border border-[#E9DDD0] rounded-xl overflow-hidden">
            {filteredFaqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={faq.q} className="bg-[#FFFDFB]">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[#FDF8F3] transition-colors cursor-pointer"
                  >
                    <span className="text-xs sm:text-sm font-semibold text-[#15110E]">
                      {faq.q}
                    </span>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[#C24A18] shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#6B615A] shrink-0" aria-hidden="true" />
                    )}
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-4 text-xs text-[#6B615A] leading-relaxed bg-[#FDF8F3] border-t border-[#EFE5DA] pt-3">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Action Footer */}
      <section className="rounded-[20px] bg-[#1B1612] text-[#FDF8F3] p-6 sm:p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-5">
        <div className="space-y-1">
          <h3 className="font-serif text-lg sm:text-xl font-bold">{copy.footerCtaTitle}</h3>
          <p className="text-xs sm:text-sm text-[#C8BDB2]">{copy.footerCtaSub}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onSwitchToSubmit}
            className="h-10 px-4 rounded-xl bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            <span>{copy.btnSubmit}</span>
          </button>

          {isAuthenticated ? (
            <button
              type="button"
              onClick={onSwitchToTrack}
              className="h-10 px-4 rounded-xl bg-[#FFFDFB] hover:bg-[#F7ECDF] text-[#15110E] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Search className="w-4 h-4 text-[#C24A18]" aria-hidden="true" />
              <span>{copy.btnTrack}</span>
            </button>
          ) : (
            <>
              <Link
                href="/login"
                className="h-10 px-4 rounded-xl bg-[#2B231D] hover:bg-[#3A3028] border border-[#453A31] text-[#FDF8F3] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                <span>{copy.btnLogin}</span>
              </Link>
              <Link
                href="/signup"
                className="h-10 px-4 rounded-xl bg-[#FFFDFB] hover:bg-[#F7ECDF] text-[#15110E] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <UserPlus className="w-4 h-4 text-[#C24A18]" aria-hidden="true" />
                <span>{copy.btnSignup}</span>
              </Link>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
