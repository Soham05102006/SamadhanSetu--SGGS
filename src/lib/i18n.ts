export type LangCode = "en" | "hi" | "mr";

const MARATHI_DIGITS = ["०", "१", "२", "३", "४", "५", "६", "७", "८", "९"];

export function toLocalizedDigits(value: string | number, lang: LangCode): string {
  const raw = String(value ?? "");
  if (lang === "en") return raw;
  return raw.replace(/\d/g, (d) => MARATHI_DIGITS[Number(d)] ?? d);
}

export function formatLocalizedNumber(value: number, lang: LangCode): string {
  const safe = Number.isFinite(value) ? value : 0;
  const formatted = safe.toLocaleString("en-IN");
  return lang === "en" ? formatted : toLocalizedDigits(formatted, lang);
}

export const LANGUAGE_LABELS: Record<string, string> = {
  en: "English (en)",
  hi: "हिन्दी / Hindi (hi)",
  mr: "मराठी / Marathi (mr)",
};

export const FOLLOW_UP_QUESTIONS: Record<
  LangCode,
  { complaint_detail: string; taluka: string; locality: string }
> = {
  en: {
    complaint_detail:
      "Please describe the issue in a bit more detail (what happened and since when).",
    taluka: "Which taluka in Nanded district is this issue located in?",
    locality: "Please provide the village, ward, or nearest landmark.",
  },
  hi: {
    complaint_detail:
      "कृपया समस्या का थोड़ा और विवरण दें (क्या हुआ और कब से हो रहा है)।",
    taluka: "यह समस्या नांदेड़ जिले के किस तालुका में है?",
    locality: "कृपया गाँव, वार्ड या निकटतम प्रमुख स्थान (लैंडमार्क) बताएं।",
  },
  mr: {
    complaint_detail:
      "कृपया तक्रारीचा थोडा अधिक तपशील द्या (काय घडले आणि कधीपासून होत आहे).",
    taluka: "ही समस्या नांदेड जिल्ह्यातील कोणत्या तालुक्यात आहे?",
    locality: "कृपया गाव, प्रभाग किंवा जवळचे प्रमुख ठिकाण (लँडमार्क) सांगा.",
  },
};

export function getLocalizedFollowUp(
  lang: string | undefined,
  field: "complaint_detail" | "taluka" | "locality"
): string {
  const code: LangCode = lang === "hi" || lang === "mr" ? lang : "en";
  return FOLLOW_UP_QUESTIONS[code][field];
}

export function getLocalizedCitizenNotification(
  lang: string | undefined,
  grievanceId: string,
  deptName: string
): string {
  if (lang === "hi") {
    return `[डेमो सूचना] आपकी शिकायत ${grievanceId} को ${deptName} को भेज दिया गया है (मॉक कार्य आदेश बनाया गया)।`;
  }
  if (lang === "mr") {
    return `[डेमो सूचना] तुमची तक्रार ${grievanceId} ही ${deptName} कडे पाठवण्यात आली आहे (मॉक वर्क ऑर्डर तयार केला आहे).`;
  }
  return `[Demo Notification] Your grievance ${grievanceId} has been routed to ${deptName} (Mock Work Order created).`;
}

export const UI_COPY: Record<
  LangCode,
  {
    brand: string;
    tagline: string;
    heroTitle: string;
    heroSubtitle: string;
    submitCta: string;
    trackCta: string;
    staffCta: string;
    complaintLabel: string;
    complaintPlaceholder: string;
    voiceStart: string;
    voiceStop: string;
    voiceUnsupported: string;
    voiceError: string;
    talukaLabel: string;
    talukaAutoOption: string;
    localityLabel: string;
    localityPlaceholder: string;
    nameLabel: string;
    contactLabel: string;
    attachLabel: string;
    analyzeBtn: string;
    analyzingBtn: string;
    reviewTitle: string;
    confirmBtn: string;
    submittingBtn: string;
    backEditBtn: string;
    missingInfoTitle: string;
    missingInfoHint: string;
    aiSummaryHeading: string;
    categoryLabel: string;
    deptLabel: string;
    prioritySlaLabel: string;
    locationLabel: string;
    receiptTitle: string;
    receiptSubtitle: string;
    grievanceIdLabel: string;
    statusLabel: string;
    incidentGroupLabel: string;
    submitAnotherBtn: string;
    trackTitle: string;
    trackPlaceholder: string;
    trackBtn: string;
    infoRequestsTitle: string;
    replyPlaceholder: string;
    sendReplyBtn: string;
    notificationsTitle: string;
    auditTimelineTitle: string;
    disputeTitle: string;
    disputePlaceholder: string;
    disputeBtn: string;
    reopenBtn: string;
    demoBanner: string;
    step1Title: string;
    step2Title: string;
    step3Title: string;
    privacyTitle: string;
    privacyBrief: string;
    privacyMoreBtn: string;
    privacyLessBtn: string;
    demoSamplesToggle: string;
    myCasesTitle: string;
    noCasesMsg: string;
    stepSubmitted: string;
    stepReview: string;
    stepAction: string;
    stepResolved: string;
    helpCta: string;
    heroBadge: string;
    stepBadgePrefix: string;
    step1Subtitle: string;
    step2Subtitle: string;
    step3Subtitle: string;
    clearTextBtn: string;
    charCountSuffix: string;
    minCharsHint: string;
    liveAiBadge: string;
    liveAiIdleHint: string;
    applyLocationHint: string;
    locationTip: string;
    namePlaceholder: string;
    contactPlaceholder: string;
    contactValidPhone: string;
    contactValidEmail: string;
    contactInvalidError: string;
    uploadHint: string;
    uploadRestrictions: string;
    aiCardTitle: string;
    aiCardSubtitle: string;
    privacyBullet1Title: string;
    privacyBullet1Desc: string;
    privacyBullet2Title: string;
    privacyBullet2Desc: string;
    privacyBullet3Title: string;
    privacyBullet3Desc: string;
    privacyBullet4Title: string;
    privacyBullet4Desc: string;
    copyIdBtn: string;
    copiedIdBtn: string;
    traceIdLabel: string;
    stageFill: string;
    stageReview: string;
    stageDone: string;
    trackSubtitle: string;
    trackSearchValidationEmpty: string;
    trackSearchValidationFormat: string;
    recentSearchesLabel: string;
    sampleIdsLabel: string;
    timelineHeading: string;
    aiInsightsHeading: string;
    deptInfoHeading: string;
    fullComplaintHeading: string;
    printReceiptBtn: string;
    viewFullComplaintBtn: string;
    hideFullComplaintBtn: string;
    myCasesFilterPlaceholder: string;
    myCasesAllStatuses: string;
    myCasesSortNewest: string;
    myCasesSortOldest: string;
    myCasesFirstCta: string;
    helpSectionTitle: string;
    helpSectionSubtitle: string;
  }
> = {
  en: {
    brand: "SamadhanSetu",
    tagline: "Agentic AI-Powered Grievance Redressal • Nanded District (Demo)",
    heroTitle: "Submit & Track Civic Grievances with Transparent AI Triage",
    heroSubtitle:
      "Describe your issue in English, Hindi, or Marathi. Our AI checks completeness, applies district policy rules, groups related incidents, and routes your case for human review.",
    submitCta: "Submit a Complaint",
    trackCta: "Track Existing Case",
    staffCta: "Staff Portal",
    complaintLabel: "Describe your grievance",
    complaintPlaceholder:
      "Example: Water pipeline is leaking near Mukhed Town main road since yesterday morning...",
    voiceStart: "Speak (Voice Input)",
    voiceStop: "Stop Listening",
    voiceUnsupported: "Voice input is unavailable in this browser; please type your complaint below.",
    voiceError: "Voice capture could not complete. You can continue typing your complaint below.",
    talukaLabel: "Taluka (Nanded District)",
    talukaAutoOption: "Auto-detect or select taluka...",
    localityLabel: "Village / Ward / Landmark",
    localityPlaceholder: "e.g., Vazirabad, Kinwat Town, CIDCO",
    nameLabel: "Your Name (Optional; hidden automatically for sensitive cases)",
    contactLabel: "Contact Phone / Email (Optional, demo only)",
    attachLabel: "Attach Photos or PDFs (Optional)",
    analyzeBtn: "Review AI Classification",
    analyzingBtn: "Analyzing with SamadhanSetu AI...",
    reviewTitle: "Review AI Classification & Confirm",
    confirmBtn: "Confirm & Submit Grievance",
    submittingBtn: "Submitting...",
    backEditBtn: "Edit Details",
    missingInfoTitle: "Missing Critical Information",
    missingInfoHint: "Click Edit Details to add these now, or submit and reply later in Track Case.",
    aiSummaryHeading: "AI Structured Summary (For Staff)",
    categoryLabel: "Category (Source of Truth)",
    deptLabel: "Responsible Department",
    prioritySlaLabel: "Priority & SLA",
    locationLabel: "Location",
    receiptTitle: "Grievance Confirmed & Registered",
    receiptSubtitle: "Your complaint has been logged with a traceable ID and routed per district policy.",
    grievanceIdLabel: "Grievance ID",
    statusLabel: "Status",
    incidentGroupLabel: "Incident Group",
    submitAnotherBtn: "Submit Another",
    trackTitle: "Track Your Grievance",
    trackPlaceholder: "Enter Grievance ID (e.g., GRV-00001)",
    trackBtn: "Track Case",
    infoRequestsTitle: "Officer / Intake Information Requests",
    replyPlaceholder: "Type your response...",
    sendReplyBtn: "Send Reply",
    notificationsTitle: "Citizen Status Messages (Demo)",
    auditTimelineTitle: "Case Audit Timeline",
    disputeTitle: "Not satisfied with resolution? Dispute or Request Reopening",
    disputePlaceholder: "Explain why you are disputing or reopening this case...",
    disputeBtn: "Dispute Decision",
    reopenBtn: "Request Reopen",
    demoBanner:
      "Hackathon Demo Mode: Synthetic Nanded district data & mocked department dispatch channels. No real government systems are contacted.",
    step1Title: "1. Describe your issue",
    step2Title: "2. Set location",
    step3Title: "3. Contact & evidence (optional)",
    privacyTitle: "Safety & Privacy",
    privacyBrief: "You always review your complaint before submission. Sensitive cases automatically protect your identity.",
    privacyMoreBtn: "View policy details",
    privacyLessBtn: "Hide details",
    demoSamplesToggle: "Demo sample inputs (Synthetic)",
    myCasesTitle: "My Submitted Cases",
    noCasesMsg: "No cases submitted in this session yet.",
    stepSubmitted: "Submitted",
    stepReview: "In Review",
    stepAction: "In Progress",
    stepResolved: "Resolved",
    helpCta: "Help & Guide",
    heroBadge: "Nanded District • Digital Civic Redressal",
    stepBadgePrefix: "STEP",
    step1Subtitle: "Explain what happened, where, and since when. You can type or use voice input in EN, HI, or MR.",
    step2Subtitle: "Select the taluka and nearest village, ward, or landmark so your case reaches the right office quickly.",
    step3Subtitle: "Add optional contact details for updates and attach supporting photos or PDF documents.",
    clearTextBtn: "Clear text",
    charCountSuffix: "chars",
    minCharsHint: "Write at least 15 characters for complete AI triage",
    liveAiBadge: "Live AI Triage Suggestion",
    liveAiIdleHint: "Start typing your complaint (12+ characters) to see live category, department & priority detection.",
    applyLocationHint: "Use detected location",
    locationTip: "Leaving location blank is allowed, but adding Taluka & Landmark helps avoid follow-up delays.",
    namePlaceholder: "Enter your full name (optional)",
    contactPlaceholder: "10-digit mobile number or email (optional)",
    contactValidPhone: "Valid mobile number format",
    contactValidEmail: "Valid email address format",
    contactInvalidError: "Please enter a valid 10-digit phone number or email address, or leave blank.",
    uploadHint: "Drag & drop files here, or click to browse",
    uploadRestrictions: "JPG, PNG, or PDF only • Max 5 MB per file (up to 5 files)",
    aiCardTitle: "Smart AI Assistance",
    aiCardSubtitle: "Real-time policy-backed triage across 20 departments & 30 civic categories.",
    privacyBullet1Title: "Personal Information Protection",
    privacyBullet1Desc: "Contact info is optional and never exposed publicly or shared across citizens.",
    privacyBullet2Title: "Sensitive Complaint Handling",
    privacyBullet2Desc: "Safety, harassment, child protection & health cases mask identity and enforce human review.",
    privacyBullet3Title: "Secure Document Submission",
    privacyBullet3Desc: "Uploaded JPG, PNG, and PDF files are stored per-case with audit metadata.",
    privacyBullet4Title: "Transparent Citizen Control",
    privacyBullet4Desc: "You review, edit, and confirm the structured complaint before it is logged.",
    copyIdBtn: "Copy ID",
    copiedIdBtn: "Copied!",
    traceIdLabel: "Trace ID",
    stageFill: "1. Enter Details",
    stageReview: "2. AI Review & Confirm",
    stageDone: "3. Registered",
    trackSubtitle: "Enter your Grievance ID (e.g. GRV-00001) to view real-time status, AI triage insights, department routing, and audit history.",
    trackSearchValidationEmpty: "Please enter a Grievance ID to track.",
    trackSearchValidationFormat: "Enter a valid Grievance ID such as GRV-00001 (letters, numbers, and hyphens only).",
    recentSearchesLabel: "Recent Searches",
    sampleIdsLabel: "Synthetic Demo Samples",
    timelineHeading: "Case Progress Timeline",
    aiInsightsHeading: "AI Triage Insights",
    deptInfoHeading: "Assigned Department Details",
    fullComplaintHeading: "Full Complaint & Evidence",
    printReceiptBtn: "Print / Save PDF Receipt",
    viewFullComplaintBtn: "View Full Complaint",
    hideFullComplaintBtn: "Collapse Full Details",
    myCasesFilterPlaceholder: "Search by ID, category, or keyword...",
    myCasesAllStatuses: "All Statuses",
    myCasesSortNewest: "Newest First",
    myCasesSortOldest: "Oldest First",
    myCasesFirstCta: "Submit Your First Complaint",
    helpSectionTitle: "Help & Citizen Support Guide",
    helpSectionSubtitle: "Understand tracking IDs, status meanings, official SLA timelines, and department escalation.",
  },
  hi: {
    brand: "समाधानसेतु",
    tagline: "एजेंटिक एआई शिकायत निवारण प्रणाली • नांदेड़ जिला (डेमो)",
    heroTitle: "पारदर्शी एआई जांच के साथ अपनी शिकायत दर्ज और ट्रैक करें",
    heroSubtitle:
      "अपनी समस्या अंग्रेजी, हिंदी या मराठी में लिखें या बोलें। हमारा एआई विवरण की जांच करता है, नीति नियम लागू करता है और सही अधिकारी को भेजता है।",
    submitCta: "शिकायत दर्ज करें",
    trackCta: "शिकायत ट्रैक करें",
    staffCta: "स्टाफ पोर्टल",
    complaintLabel: "अपनी शिकायत लिखें",
    complaintPlaceholder:
      "उदाहरण: मुखेड टाउन मुख्य सड़क के पास कल सुबह से पानी की पाइपलाइन लीक हो रही है...",
    voiceStart: "बोलकर लिखें (वॉइस इनपुट)",
    voiceStop: "सुनना बंद करें",
    voiceUnsupported: "इस ब्राउज़र में वॉइस इनपुट उपलब्ध नहीं है; कृपया नीचे टाइप करें।",
    voiceError: "वॉइस इनपुट पूरा नहीं हो सका। आप नीचे अपनी शिकायत टाइप करना जारी रख सकते हैं।",
    talukaLabel: "तालुका (नांदेड़ जिला)",
    talukaAutoOption: "तालुका चुनें या स्वतः पहचानें...",
    localityLabel: "गाँव / वार्ड / स्थान",
    localityPlaceholder: "जैसे: वजीराबाद, किनवट टाउन, सिडको",
    nameLabel: "आपका नाम (वैकल्पिक; संवेदनशील मामलों में गोपनीय रखा जाएगा)",
    contactLabel: "संपर्क नंबर / ईमेल (वैकल्पिक, केवल डेमो)",
    attachLabel: "फोटो या पीडीएफ संलग्न करें (वैकल्पिक)",
    analyzeBtn: "एआई वर्गीकरण की समीक्षा करें",
    analyzingBtn: "समाधानसेतु एआई जांच कर रहा है...",
    reviewTitle: "एआई वर्गीकरण की समीक्षा करें और पुष्टि करें",
    confirmBtn: "पुष्टि करें और शिकायत दर्ज करें",
    submittingBtn: "दर्ज किया जा रहा है...",
    backEditBtn: "विवरण बदलें",
    missingInfoTitle: "आवश्यक जानकारी अधूरी है",
    missingInfoHint: "विवरण अभी जोड़ने के लिए 'विवरण बदलें' दबाएं, या सबमिट करके बाद में ट्रैक पेज पर जवाब दें।",
    aiSummaryHeading: "एआई संरचित सारांश (स्टाफ के लिए)",
    categoryLabel: "श्रेणी (नीति आधार)",
    deptLabel: "संबंधित विभाग",
    prioritySlaLabel: "प्राथमिकता और समय-सीमा (SLA)",
    locationLabel: "स्थान",
    receiptTitle: "शिकायत की पुष्टि और पंजीकरण हो गया",
    receiptSubtitle: "आपकी शिकायत एक ट्रेस करने योग्य आईडी के साथ दर्ज हो गई है।",
    grievanceIdLabel: "शिकायत आईडी",
    statusLabel: "स्थिति",
    incidentGroupLabel: "संबंधित घटना समूह",
    submitAnotherBtn: "नई शिकायत दर्ज करें",
    trackTitle: "अपनी शिकायत की स्थिति देखें",
    trackPlaceholder: "शिकायत आईडी दर्ज करें (जैसे GRV-00001)",
    trackBtn: "स्थिति देखें",
    infoRequestsTitle: "अधिकारी / इनटेक जानकारी अनुरोध",
    replyPlaceholder: "अपना उत्तर लिखें...",
    sendReplyBtn: "उत्तर भेजें",
    notificationsTitle: "नागरिक स्थिति संदेश (डेमो)",
    auditTimelineTitle: "शिकायत ऑडिट समयरेखा",
    disputeTitle: "समाधान से संतुष्ट नहीं हैं? आपत्ति दर्ज करें या पुनः खोलने का अनुरोध करें",
    disputePlaceholder: "बताएं कि आप इस निर्णय पर आपत्ति क्यों कर रहे हैं...",
    disputeBtn: "निर्णय पर आपत्ति",
    reopenBtn: "पुनः खोलने का अनुरोध",
    demoBanner:
      "हैकथॉन डेमो मोड: यह सिंथेटिक डेटा और मॉक डिस्पैच का उपयोग करता है। किसी वास्तविक सरकारी सिस्टम से संपर्क नहीं किया जाता।",
    step1Title: "1. अपनी समस्या बताएं",
    step2Title: "2. स्थान चुनें",
    step3Title: "3. संपर्क और प्रमाण (वैकल्पिक)",
    privacyTitle: "सुरक्षा और गोपनीयता",
    privacyBrief: "सबमिट करने से पहले आप हमेशा अपनी शिकायत की समीक्षा करते हैं। संवेदनशील मामलों में आपकी पहचान स्वतः सुरक्षित रखी जाती है।",
    privacyMoreBtn: "नीति विवरण देखें",
    privacyLessBtn: "विवरण छिपाएं",
    demoSamplesToggle: "डेमो नमूना शिकायतें (सिंथेटिक)",
    myCasesTitle: "मेरी दर्ज शिकायतें",
    noCasesMsg: "इस सत्र में अभी तक कोई शिकायत दर्ज नहीं की गई है।",
    stepSubmitted: "दर्ज",
    stepReview: "समीक्षा में",
    stepAction: "प्रगति पर",
    stepResolved: "समाधान",
    helpCta: "सहायता और मार्गदर्शन",
    heroBadge: "नांदेड़ जिला • डिजिटल जन-शिकायत निवारण",
    stepBadgePrefix: "चरण",
    step1Subtitle: "बताएं कि क्या समस्या है, कहाँ है और कब से है। आप अंग्रेजी, हिंदी या मराठी में लिख या बोल सकते हैं।",
    step2Subtitle: "सही कार्यालय तक शीघ्र पहुँचने के लिए तालुका और गाँव, वार्ड या प्रमुख स्थान चुनें।",
    step3Subtitle: "वैकल्पिक संपर्क विवरण जोड़ें और प्रमाण के लिए फोटो या पीडीएफ संलग्न करें।",
    clearTextBtn: "टेक्स्ट साफ़ करें",
    charCountSuffix: "अक्षर",
    minCharsHint: "पूर्ण एआई जांच के लिए कम से कम 15 अक्षर लिखें",
    liveAiBadge: "लाइव एआई जांच सुझाव",
    liveAiIdleHint: "लाइव श्रेणी, विभाग और प्राथमिकता पहचान देखने के लिए अपनी शिकायत लिखना शुरू करें (12+ अक्षर)।",
    applyLocationHint: "पहचाना गया स्थान उपयोग करें",
    locationTip: "स्थान खाली छोड़ सकते हैं, लेकिन तालुका और स्थान जोड़ने से देरी नहीं होती।",
    namePlaceholder: "अपना पूरा नाम लिखें (वैकल्पिक)",
    contactPlaceholder: "10-अंकीय मोबाइल नंबर या ईमेल (वैकल्पिक)",
    contactValidPhone: "मान्य मोबाइल नंबर प्रारूप",
    contactValidEmail: "मान्य ईमेल प्रारूप",
    contactInvalidError: "कृपया मान्य 10-अंकीय फ़ोन नंबर या ईमेल दर्ज करें, या इसे खाली छोड़ दें।",
    uploadHint: "फ़ाइलें यहाँ खींचें और छोड़ें, या चुनने के लिए क्लिक करें",
    uploadRestrictions: "केवल JPG, PNG, या PDF • अधिकतम 5 MB प्रति फ़ाइल (5 फ़ाइलें तक)",
    aiCardTitle: "स्मार्ट एआई सहायता",
    aiCardSubtitle: "20 विभागों और 30 नागरिक श्रेणियों में नीति-आधारित लाइव जांच।",
    privacyBullet1Title: "व्यक्तिगत जानकारी की सुरक्षा",
    privacyBullet1Desc: "संपर्क विवरण वैकल्पिक है और किसी अन्य नागरिक के साथ साझा नहीं किया जाता।",
    privacyBullet2Title: "संवेदनशील शिकायत सुरक्षा",
    privacyBullet2Desc: "सुरक्षा, उत्पीड़न, बाल संरक्षण व स्वास्थ्य मामलों में पहचान स्वतः गोपनीय रहती है।",
    privacyBullet3Title: "सुरक्षित दस्तावेज़ अपलोड",
    privacyBullet3Desc: "अपलोड की गई JPG, PNG व PDF फ़ाइलें ऑडिट मेटाडेटा के साथ सुरक्षित सहेजी जाती हैं।",
    privacyBullet4Title: "पारदर्शी नागरिक नियंत्रण",
    privacyBullet4Desc: "दर्ज होने से पहले आप हमेशा एआई वर्गीकरण की समीक्षा व संपादन कर सकते हैं।",
    copyIdBtn: "आईडी कॉपी करें",
    copiedIdBtn: "कॉपी हो गया!",
    traceIdLabel: "ट्रेस आईडी",
    stageFill: "1. विवरण भरें",
    stageReview: "2. एआई समीक्षा व पुष्टि",
    stageDone: "3. दर्ज हो गया",
    trackSubtitle: "वास्तविक स्थिति, एआई विश्लेषण, विभाग आवंटन और ऑडिट इतिहास देखने के लिए अपनी शिकायत आईडी (जैसे GRV-00001) दर्ज करें।",
    trackSearchValidationEmpty: "कृपया ट्रैक करने के लिए शिकायत आईडी दर्ज करें।",
    trackSearchValidationFormat: "कृपया GRV-00001 जैसा मान्य शिकायत आईडी प्रारूप दर्ज करें।",
    recentSearchesLabel: "हाल की खोजें",
    sampleIdsLabel: "डेमो नमूना आईडी (सिंथेटिक)",
    timelineHeading: "शिकायत प्रगति समयरेखा",
    aiInsightsHeading: "एआई शिकायत अंतर्दृष्टि",
    deptInfoHeading: "संबंधित विभाग विवरण",
    fullComplaintHeading: "पूर्ण शिकायत और प्रमाण",
    printReceiptBtn: "प्रिंट / पीडीएफ रसीद सहेजें",
    viewFullComplaintBtn: "पूर्ण शिकायत देखें",
    hideFullComplaintBtn: "विवरण समेटें",
    myCasesFilterPlaceholder: "आईडी, श्रेणी या शब्द से खोजें...",
    myCasesAllStatuses: "सभी स्थितियाँ",
    myCasesSortNewest: "नवीनतम पहले",
    myCasesSortOldest: "सबसे पुराना पहले",
    myCasesFirstCta: "अपनी पहली शिकायत दर्ज करें",
    helpSectionTitle: "सहायता और नागरिक मार्गदर्शन",
    helpSectionSubtitle: "शिकायत आईडी, स्थिति के अर्थ, समय-सीमा (SLA) और विभाग संपर्क की जानकारी समझें।",
  },
  mr: {
    brand: "समाधानसेतू",
    tagline: "एजेंटिक एआय तक्रार निवारण प्रणाली • नांदेड जिल्हा (डेमो)",
    heroTitle: "पारदर्शक एआय तपासणीसह तक्रार नोंदवा आणि ट्रॅक करा",
    heroSubtitle:
      "तुमची तक्रार इंग्रजी, हिंदी किंवा मराठीत लिहा किंवा बोला. आमचे एआय तपशील तपासते, धोरण नियम लागू करते आणि योग्य अधिकाऱ्याकडे पाठवते.",
    submitCta: "तक्रार नोंदवा",
    trackCta: "तक्रार ट्रॅक करा",
    staffCta: "स्टाफ पोर्टल",
    complaintLabel: "तुमची तक्रार लिहा",
    complaintPlaceholder:
      "उदाहरण: मुखेड टाऊन मुख्य रस्त्याजवळ काल सकाळपासून पाण्याची पाईपलाईन गळत आहे...",
    voiceStart: "बोलून नोंदवा (व्हॉइस इनपुट)",
    voiceStop: "ऐकणे थांबवा",
    voiceUnsupported: "या ब्राउझरमध्ये व्हॉइस इनपुट उपलब्ध नाही; कृपया खाली टाइप करा.",
    voiceError: "व्हॉइस इनपुट पूर्ण होऊ शकले नाही. तुम्ही खाली तक्रार टाइप करणे सुरू ठेवू शकता.",
    talukaLabel: "तालुका (नांदेड जिल्हा)",
    talukaAutoOption: "तालुका निवडा किंवा आपोआप ओळखा...",
    localityLabel: "गाव / प्रभाग / ठिकाण",
    localityPlaceholder: "उदा. वजिराबाद, किनवट टाऊन, सिडको",
    nameLabel: "तुमचे नाव (पर्यायी; संवेदनशील प्रकरणांत गोपनीय ठेवले जाईल)",
    contactLabel: "संपर्क क्रमांक / ईमेल (पर्यायी, फक्त डेमो)",
    attachLabel: "फोटो किंवा पीडीएफ जोडा (पर्यायी)",
    analyzeBtn: "एआय वर्गीकरणाचे पुनरावलोकन करा",
    analyzingBtn: "समाधानसेतू एआय तपासणी करत आहे...",
    reviewTitle: "एआय वर्गीकरणाचे पुनरावलोकन आणि पुष्टी करा",
    confirmBtn: "पुष्टी करा आणि तक्रार नोंदवा",
    submittingBtn: "नोंदवले जात आहे...",
    backEditBtn: "तपशील बदला",
    missingInfoTitle: "महत्त्वाची माहिती अपूर्ण आहे",
    missingInfoHint: "तपशील आत्ता जोडण्यासाठी 'तपशील बदला' दाबा, किंवा सबमिट करून नंतर ट्रॅक पेजवर उत्तर द्या.",
    aiSummaryHeading: "एआय संरचित सारांश (स्टाफसाठी)",
    categoryLabel: "श्रेणी (धोरण आधार)",
    deptLabel: "संबंधित विभाग",
    prioritySlaLabel: "प्राधान्य आणि कालावधी (SLA)",
    locationLabel: "ठिकाण",
    receiptTitle: "तक्रार निश्चित आणि नोंदवली गेली",
    receiptSubtitle: "तुमची तक्रार ट्रेस करण्यायोग्य आयडीसह नोंदवली गेली आहे.",
    grievanceIdLabel: "तक्रार आयडी",
    statusLabel: "स्थिती",
    incidentGroupLabel: "संबंधित घटना गट",
    submitAnotherBtn: "नवीन तक्रार नोंदवा",
    trackTitle: "तुमच्या तक्रारीची स्थिती पहा",
    trackPlaceholder: "तक्रार आयडी टाका (उदा. GRV-00001)",
    trackBtn: "स्थिती पहा",
    infoRequestsTitle: "अधिकारी / इनटेक माहिती विनंती",
    replyPlaceholder: "तुमचे उत्तर लिहा...",
    sendReplyBtn: "उत्तर पाठवा",
    notificationsTitle: "नागरिक स्थिती संदेश (डेमो)",
    auditTimelineTitle: "तक्रार ऑडिट टाइमलाइन",
    disputeTitle: "निराकरणावर समाधानी नाही? आक्षेप नोंदवा किंवा पुन्हा उघडण्याची विनंती करा",
    disputePlaceholder: "तुम्ही या निर्णयावर आक्षेप का घेत आहात ते लिहा...",
    disputeBtn: "निर्णयावर आक्षेप",
    reopenBtn: "पुन्हा उघडण्याची विनंती",
    demoBanner:
      "हॅकाथॉन डेमो मोड: सिंथेटिक डेटा आणि मॉक डिस्पॅच वापरले आहे. कोणत्याही प्रत्यक्ष सरकारी प्रणालीशी संपर्क साधला जात नाही.",
    step1Title: "1. तुमची समस्या लिहा",
    step2Title: "2. ठिकाण निवडा",
    step3Title: "3. संपर्क आणि पुरावा (पर्यायी)",
    privacyTitle: "सुरक्षा आणि गोपनीयता",
    privacyBrief: "सबमिट करण्यापूर्वी तुम्ही नेहमी तुमच्या तक्रारीचे पुनरावलोकन करता. संवेदनशील प्रकरणांत तुमची ओळख आपोआप गोपनीय ठेवली जाते.",
    privacyMoreBtn: "धोरण तपशील पहा",
    privacyLessBtn: "तपशील लपवा",
    demoSamplesToggle: "डेमो नमुना तक्रारी (सिंथेटिक)",
    myCasesTitle: "माझ्या नोंदवलेल्या तक्रारी",
    noCasesMsg: "या सत्रात अद्याप कोणतीही तक्रार नोंदवलेली नाही.",
    stepSubmitted: "नोंदवली",
    stepReview: "तपासणीत",
    stepAction: "प्रगतीपथावर",
    stepResolved: "निराकरण",
    helpCta: "मदत व मार्गदर्शन",
    heroBadge: "नांदेड जिल्हा • डिजिटल तक्रार निवारण पोर्टल",
    stepBadgePrefix: "पायरी",
    step1Subtitle: "काय समस्या आहे, कुठे आहे आणि कधीपासून आहे ते स्पष्ट करा. इंग्रजी, हिंदी किंवा मराठीत लिहा किंवा बोला.",
    step2Subtitle: "योग्य कार्यालयाकडे जलद पोहोचण्यासाठी तालुका आणि गाव, प्रभाग किंवा जवळचे ठिकाण निवडा.",
    step3Subtitle: "अपडेट्ससाठी पर्यायी संपर्क तपशील द्या आणि पुराव्यासाठी फोटो किंवा पीडीएफ जोडा.",
    clearTextBtn: "मजकूर पुसा",
    charCountSuffix: "अक्षरे",
    minCharsHint: "पूर्ण एआय तपासणीसाठी किमान १५ अक्षरे लिहा",
    liveAiBadge: "थेट एआय तपासणी सूचना",
    liveAiIdleHint: "थेट श्रेणी, विभाग आणि प्राधान्य ओळख पाहण्यासाठी तुमची तक्रार लिहिण्यास सुरुवात करा (१२+ अक्षरे).",
    applyLocationHint: "ओळखलेले ठिकाण वापरा",
    locationTip: "ठिकाण रिकामे ठेवता येते, पण तालुका व ठिकाण दिल्यास पाठपुराव्याचा विलंब टळतो.",
    namePlaceholder: "तुमचे पूर्ण नाव लिहा (पर्यायी)",
    contactPlaceholder: "१०-अंकी मोबाईल नंबर किंवा ईमेल (पर्यायी)",
    contactValidPhone: "योग्य मोबाईल नंबर स्वरूप",
    contactValidEmail: "योग्य ईमेल पत्ता स्वरूप",
    contactInvalidError: "कृपया वैध १०-अंकी फोन नंबर किंवा ईमेल टाका, किंवा रिकामे ठेवा.",
    uploadHint: "फाइल्स येथे ड्रॅग आणि ड्रॉप करा, किंवा निवडण्यासाठी क्लिक करा",
    uploadRestrictions: "फक्त JPG, PNG, WEBP किंवा PDF • कमाल ८ MB प्रति फाइल (५ फाइल्सपर्यंत)",
    aiCardTitle: "स्मार्ट एआय सहाय्य",
    aiCardSubtitle: "२० विभाग आणि ३० नागरी श्रेणींमध्ये धोरण-आधारित थेट तपासणी.",
    privacyBullet1Title: "वैयक्तिक माहितीचे संरक्षण",
    privacyBullet1Desc: "संपर्क तपशील पर्यायी आहेत आणि इतर नागरिकांसोबत कधीही शेअर केले जात नाहीत.",
    privacyBullet2Title: "संवेदनशील तक्रार हाताळणी",
    privacyBullet2Desc: "सुरक्षा, छळ, बाल संरक्षण व आरोग्य प्रकरणांत ओळख आपोआप गोपनीय ठेवली जाते.",
    privacyBullet3Title: "सुरक्षित कागदपत्र सादरीकरण",
    privacyBullet3Desc: "अपलोड केलेल्या JPG, PNG व PDF फाइल्स ऑडिट मेटाडेटासह स्वतंत्रपणे जतन केल्या जातात.",
    privacyBullet4Title: "पारदर्शक नागरिक नियंत्रण",
    privacyBullet4Desc: "अंतिम नोंदणीपूर्वी तुम्ही नेहमी एआय वर्गीकरणाचे पुनरावलोकन आणि बदल करू शकता.",
    copyIdBtn: "आयडी कॉपी करा",
    copiedIdBtn: "कॉपी झाले!",
    traceIdLabel: "ट्रेस आयडी",
    stageFill: "१. तपशील भरा",
    stageReview: "२. एआय पडताळणी",
    stageDone: "३. नोंदणी पूर्ण",
    trackSubtitle: "रिअल-टाइम स्थिती, एआय विश्लेषण, विभाग वाटप आणि ऑडिट इतिहास पाहण्यासाठी तुमचा तक्रार आयडी (उदा. GRV-00001) टाका.",
    trackSearchValidationEmpty: "कृपया ट्रॅक करण्यासाठी तक्रार आयडी टाका.",
    trackSearchValidationFormat: "कृपया GRV-00001 सारखा वैध तक्रार आयडी टाका.",
    recentSearchesLabel: "अलीकडील शोध",
    sampleIdsLabel: "डेमो नमुना आयडी (सिंथेटिक)",
    timelineHeading: "तक्रार प्रगती टाइमलाइन",
    aiInsightsHeading: "एआय तक्रार अंतर्दृष्टी",
    deptInfoHeading: "नेमलेला विभाग तपशील",
    fullComplaintHeading: "संपूर्ण तक्रार आणि पुरावे",
    printReceiptBtn: "प्रिंट / पीडीएफ पावती जतन करा",
    viewFullComplaintBtn: "संपूर्ण तक्रार पहा",
    hideFullComplaintBtn: "तपशील लपवा",
    myCasesFilterPlaceholder: "आयडी, श्रेणी किंवा शब्दाने शोधा...",
    myCasesAllStatuses: "सर्व स्थिती",
    myCasesSortNewest: "नवीनतम प्रथम",
    myCasesSortOldest: "जुने प्रथम",
    myCasesFirstCta: "तुमची पहिली तक्रार नोंदवा",
    helpSectionTitle: "मदत व नागरिक सहाय्य केंद्र",
    helpSectionSubtitle: "तक्रार आयडी, स्थितीचा अर्थ, SLA कालावधी आणि विभाग संपर्क प्रक्रिया जाणून घ्या.",
  },
};

export const NAV_COPY: Record<
  LangCode,
  {
    brand: string;
    subtitle: string;
    home: string;
    departments: string;
    howItWorks: string;
    aboutUs: string;
    submit: string;
    track: string;
    citizenLogin: string;
    citizenProfile: string;
    signUp: string;
    staffLogin: string;
    logout: string;
    active: string;
  }
> = {
  en: {
    brand: "SamadhanSetu",
    subtitle: "Agentic AI Civic Grievance Redressal",
    home: "Home",
    departments: "Departments",
    howItWorks: "How It Works",
    aboutUs: "About Us",
    submit: "Submit Complaint",
    track: "Track Complaint",
    citizenLogin: "Complaint Portal",
    citizenProfile: "Citizen Profile",
    signUp: "Sign Up",
    staffLogin: "Login",
    logout: "Logout",
    active: "Active",
  },
  hi: {
    brand: "समाधानसेतु",
    subtitle: "एजेंटिक एआई नागरिक शिकायत निवारण",
    home: "होम",
    departments: "विभाग",
    howItWorks: "कार्यप्रणाली",
    aboutUs: "हमारे बारे में",
    submit: "शिकायत दर्ज करें",
    track: "शिकायत ट्रैक करें",
    citizenLogin: "शिकायत पोर्टल",
    citizenProfile: "नागरिक प्रोफ़ाइल",
    signUp: "साइन अप",
    staffLogin: "लॉगिन",
    logout: "लॉगआउट",
    active: "सक्रिय",
  },
  mr: {
    brand: "समाधानसेतू",
    subtitle: "एजेंटिक एआय नागरी तक्रार निवारण",
    home: "मुख्यपृष्ठ",
    departments: "विभाग",
    howItWorks: "कार्यपद्धती",
    aboutUs: "आमच्याबद्दल",
    submit: "तक्रार नोंदवा",
    track: "तक्रार ट्रॅक करा",
    citizenLogin: "तक्रार पोर्टल",
    citizenProfile: "नागरिक प्रोफाइल",
    signUp: "साइन अप",
    staffLogin: "लॉगिन",
    logout: "लॉगआउट",
    active: "सक्रिय",
  },
};

export const HOME_COPY: Record<
  LangCode,
  {
    heroBadge: string;
    heroTitleLead: string;
    heroTitleHighlight: string;
    heroDesc: string;
    ctaSubmit: string;
    ctaTrack: string;
    ctaDepartments: string;
    statsHeading: string;
    statsNote: string;
    statTotalDepts: string;
    statTotalDeptsSub: string;
    statTotalComplaints: string;
    statTotalComplaintsSub: string;
    statResolved: string;
    statResolvedSub: string;
    statProcessing: string;
    statProcessingSub: string;
    howTag: string;
    howTitle: string;
    howSubtitle: string;
    howHelpLink: string;
    step1Title: string;
    step1Desc: string;
    step2Title: string;
    step2Desc: string;
    step3Title: string;
    step3Desc: string;
    step4Title: string;
    step4Desc: string;
    aiSectionTag: string;
    aiSectionTitle: string;
    aiSectionDesc: string;
    deptTag: string;
    deptTitle: string;
    deptSubtitle: string;
    deptAllLink: string;
    aboutTag: string;
    aboutTitle: string;
    aboutDesc: string;
    trust1Title: string;
    trust1Desc: string;
    trust2Title: string;
    trust2Desc: string;
    trust3Title: string;
    trust3Desc: string;
    faqTitle: string;
    faqSubtitle: string;
    bottomPrompt: string;
    bottomCitizenCta: string;
    bottomStaffCta: string;
    illusPill: string;
    illusHub: string;
    illusCare: string;
  }
> = {
  en: {
    heroBadge: "DIGITAL CIVIC GOVERNANCE • NANDED DISTRICT",
    heroTitleLead: "Your Voice. Your Rights.",
    heroTitleHighlight: "Our Responsibility.",
    heroDesc:
      "A smarter, faster, and more transparent way to resolve public grievances through AI-powered governance.",
    ctaSubmit: "Submit a Complaint",
    ctaTrack: "Track Your Complaint",
    ctaDepartments: "Explore Departments",
    statsHeading: "Platform Data Snapshot",
    statsNote: "Aggregate counts from Supabase PostgreSQL database (Synthetic demo dataset)",
    statTotalDepts: "Departments",
    statTotalDeptsSub: "Connected civic service units",
    statTotalComplaints: "Complaints Logged",
    statTotalComplaintsSub: "Individual Grievance IDs",
    statResolved: "Resolved / Closed",
    statResolvedSub: "Completed case records",
    statProcessing: "Under Processing",
    statProcessingSub: "Active officer & AI review",
    howTag: "4-Step Transparent Workflow",
    howTitle: "How SamadhanSetu Works",
    howSubtitle:
      "From multilingual reporting to verified human resolution, every step is traceable.",
    howHelpLink: "Citizen Help Guide",
    step1Title: "1. Submit in Your Language",
    step1Desc: "Type or speak in English, Hindi, or Marathi and attach supporting photos or PDFs.",
    step2Title: "2. 6-Agent AI Triage",
    step2Desc: "Intake, Policy Gate, Case Memory, Incident Grouping & SLA Risk agents structure your case.",
    step3Title: "3. Review & Confirm",
    step3Desc: "Inspect and edit the suggested category and department before final submission.",
    step4Title: "4. Track & Resolve",
    step4Desc: "Follow real-time status milestones, reply to info requests, or dispute resolutions.",
    aiSectionTag: "Agentic AI Pipeline",
    aiSectionTitle: "Intelligent Assistance with Mandatory Human Oversight",
    aiSectionDesc:
      "Six specialized agents structure complaints, detect local clusters, and estimate SLA risks—while sensitive, disputed, and low-confidence cases always route to human officers.",
    deptTag: "Department-Wise Governance",
    deptTitle: "Connected District Departments",
    deptSubtitle:
      "Inspect any department to view its service scope, policy rules, and dedicated queue.",
    deptAllLink: "Open Full Directory",
    aboutTag: "About Us & Citizen Protection",
    aboutTitle: "Built for Trust, Privacy & Accountability",
    aboutDesc:
      "SamadhanSetu preserves citizen words verbatim, masks personal identity on sensitive cases, never silently deletes flagged reports, and keeps individual Grievance IDs separate.",
    trust1Title: "Multilingual Access",
    trust1Desc:
      "Submit in English, Hindi, or Marathi. Original complaint text is preserved verbatim.",
    trust2Title: "Privacy & Sensitive Care",
    trust2Desc:
      "Sensitive categories automatically hide citizen identity and require human officer review.",
    trust3Title: "Individual Traceability",
    trust3Desc:
      "Every citizen receives an independent Grievance ID and audit timeline, even in incident clusters.",
    faqTitle: "Frequently Asked Questions",
    faqSubtitle: "Clear answers for citizens using SamadhanSetu.",
    bottomPrompt: "Ready to submit a grievance or open your departmental officer workspace?",
    bottomCitizenCta: "Open Citizen Portal",
    bottomStaffCta: "Staff / Officer Login",
    illusPill: "6-Agent Policy-Verified Routing",
    illusHub: "SAMADHANSETU CIVIC GOVERNANCE HUB",
    illusCare: "Human-in-the-Loop Oversight",
  },
  hi: {
    heroBadge: "डिजिटल नागरिक प्रशासन • नांदेड़ जिला",
    heroTitleLead: "आपकी आवाज़। आपके अधिकार।",
    heroTitleHighlight: "हमारी ज़िम्मेदारी।",
    heroDesc:
      "एआई-सक्षम पारदर्शी प्रशासन के माध्यम से जन-शिकायतों के तेज़, सरल और जवाबदेह समाधान का मंच।",
    ctaSubmit: "शिकायत दर्ज करें",
    ctaTrack: "शिकायत ट्रैक करें",
    ctaDepartments: "विभाग देखें",
    statsHeading: "प्लेटफ़ॉर्म डेटा सारांश",
    statsNote: "Supabase PostgreSQL डेटाबेस से वास्तविक गणना (सिंथेटिक डेमो डेटा)",
    statTotalDepts: "कुल विभाग",
    statTotalDeptsSub: "जुड़े नागरिक सेवा विभाग",
    statTotalComplaints: "दर्ज शिकायतें",
    statTotalComplaintsSub: "ट्रेसेबल शिकायत आईडी",
    statResolved: "समाधान / बंद",
    statResolvedSub: "पूर्ण किए गए मामले",
    statProcessing: "प्रक्रियाधीन",
    statProcessingSub: "सक्रिय अधिकारी व एआई समीक्षा",
    howTag: "४-चरणीय पारदर्शी प्रक्रिया",
    howTitle: "समाधानसेतु कैसे काम करता है",
    howSubtitle: "बहुभाषी शिकायत दर्ज करने से लेकर सत्यापित समाधान तक हर चरण ट्रेस करने योग्य है।",
    howHelpLink: "नागरिक सहायता मार्गदर्शिका",
    step1Title: "१. अपनी भाषा में दर्ज करें",
    step1Desc: "अंग्रेजी, हिंदी या मराठी में लिखें या बोलें और फोटो या पीडीएफ जोड़ें।",
    step2Title: "२. ६-एजेंट एआई जांच",
    step2Desc: "इनटेक, नीति गेट, केस मेमोरी, घटना समूह और एसएलए (SLA) जोखिम एजेंट मामले को संरचित करते हैं।",
    step3Title: "३. समीक्षा व पुष्टि",
    step3Desc: "अंतिम सबमिशन से पहले सुझाई गई श्रेणी और विभाग की जांच व संपादन करें।",
    step4Title: "४. ट्रैक व समाधान",
    step4Desc: "हर चरण की स्थिति देखें, प्रश्न का उत्तर दें या आवश्यकता होने पर पुनः समीक्षा मांगें।",
    aiSectionTag: "एजेंटिक एआई पाइपलाइन",
    aiSectionTitle: "अनिवार्य मानव निगरानी के साथ स्मार्ट सहायता",
    aiSectionDesc:
      "छह विशेष एजेंट शिकायतों को संरचित करते हैं और क्लस्टर पहचानते हैं—जबकि संवेदनशील व विवादित मामले हमेशा मानव अधिकारियों को भेजे जाते हैं।",
    deptTag: "विभाग-वार प्रबंधन",
    deptTitle: "जुड़े हुए जिला विभाग",
    deptSubtitle: "सेवा क्षेत्र, नीति नियम और कतार देखने के लिए कोई भी विभाग चुनें।",
    deptAllLink: "पूरी निर्देशिका खोलें",
    aboutTag: "हमारे बारे में व डेटा सुरक्षा",
    aboutTitle: "विश्वास, गोपनीयता और जवाबदेही के लिए निर्मित",
    aboutDesc:
      "समाधानसेतु आपकी मूल शिकायत को सुरक्षित रखता है, संवेदनशील मामलों में पहचान छुपाता है और किसी भी रिपोर्ट को चुपचाप हटाता नहीं है।",
    trust1Title: "बहुभाषी सुविधा",
    trust1Desc: "अंग्रेजी, हिंदी या मराठी में शिकायत दर्ज करें। मूल विवरण ज्यों का त्यों रहता है।",
    trust2Title: "गोपनीयता व संवेदनशील सुरक्षा",
    trust2Desc: "संवेदनशील श्रेणियां पहचान स्वतः गोपनीय रखती हैं और मानव समीक्षा अनिवार्य करती हैं।",
    trust3Title: "व्यक्तिगत ट्रैकिंग",
    trust3Desc: "घटना समूह में भी प्रत्येक नागरिक को अलग शिकायत आईडी और ऑडिट समयरेखा मिलती है।",
    faqTitle: "अक्सर पूछे जाने वाले प्रश्न",
    faqSubtitle: "समाधानसेतु उपयोगकर्ताओं के लिए स्पष्ट उत्तर।",
    bottomPrompt: "क्या आप शिकायत दर्ज करना चाहते हैं या अधिकारी कार्यक्षेत्र खोलना चाहते हैं?",
    bottomCitizenCta: "नागरिक पोर्टल खोलें",
    bottomStaffCta: "स्टाफ / अधिकारी लॉगिन",
    illusPill: "६-एजेंट नीति-सत्यापित रूटिंग",
    illusHub: "समाधानसेतु नागरिक प्रशासन केंद्र",
    illusCare: "मानव-सत्यापित निगरानी",
  },
  mr: {
    heroBadge: "डिजिटल नागरी प्रशासन • नांदेड जिल्हा",
    heroTitleLead: "तुमचा आवाज. तुमचे हक्क.",
    heroTitleHighlight: "आमची जबाबदारी.",
    heroDesc:
      "एआय-सक्षम पारदर्शक प्रशासनाद्वारे नागरी तक्रारी जलद, सोप्या आणि विश्वासार्हपणे सोडवण्याचे व्यासपीठ.",
    ctaSubmit: "तक्रार नोंदवा",
    ctaTrack: "तक्रार ट्रॅक करा",
    ctaDepartments: "विभाग पहा",
    statsHeading: "प्लॅटफॉर्म डेटा सारांश",
    statsNote: "Supabase PostgreSQL डेटाबेसमधून प्रत्यक्ष आकडेवारी (सिंथेटिक डेमो डेटा)",
    statTotalDepts: "एकूण विभाग",
    statTotalDeptsSub: "जोडलेले नागरी सेवा विभाग",
    statTotalComplaints: "नोंदवलेल्या तक्रारी",
    statTotalComplaintsSub: "स्वतंत्र तक्रार आयडी",
    statResolved: "निराकरण झालेले",
    statResolvedSub: "पूर्ण झालेली प्रकरणे",
    statProcessing: "प्रक्रियेतील",
    statProcessingSub: "अधिकारी व एआय तपासणी",
    howTag: "४-टप्प्यांची पारदर्शक कार्यपद्धती",
    howTitle: "समाधानसेतू कसे कार्य करते",
    howSubtitle: "बहुभाषिक नोंदणीपासून पडताळलेल्या निराकरणापर्यंत प्रत्येक टप्पा पारदर्शक आहे.",
    howHelpLink: "नागरिक मदत मार्गदर्शक",
    step1Title: "१. तुमच्या भाषेत नोंदवा",
    step1Desc: "इंग्रजी, हिंदी किंवा मराठीत लिहा किंवा बोला आणि फोटो किंवा पीडीएफ जोडा.",
    step2Title: "२. ६-एजंट एआय तपासणी",
    step2Desc: "इनटेक, धोरण पडताळणी, जुने संदर्भ, घटना गट आणि वेळेचा धोका एजंट तक्रार संरचित करतात.",
    step3Title: "३. पडताळणी व पुष्टी",
    step3Desc: "अंतिम नोंदणीपूर्वी सुचवलेली श्रेणी आणि विभाग तपासा व आवश्यक असल्यास बदला.",
    step4Title: "४. ट्रॅक व निराकरण",
    step4Desc: "थेट प्रगती पहा, माहिती विनंतीला उत्तर द्या किंवा निर्णयावर पुनर्विचार मागवा.",
    aiSectionTag: "एजेंटिक एआय प्रणाली",
    aiSectionTitle: "अनिवार्य मानवी देखरेखीसह स्मार्ट सहाय्य",
    aiSectionDesc:
      "सहा विशेष एजंट तक्रारी संरचित करतात आणि गट ओळखतात—मात्र संवेदनशील व वादग्रस्त प्रकरणे नेहमी मानवी अधिकाऱ्यांकडे जातात.",
    deptTag: "विभागनिहाय व्यवस्थापन",
    deptTitle: "जोडलेले जिल्हा विभाग",
    deptSubtitle: "सेवा क्षेत्र, धोरण नियम आणि थेट रांग पाहण्यासाठी कोणताही विभाग निवडा.",
    deptAllLink: "पूर्ण निर्देशिका उघडा",
    aboutTag: "आमच्याबद्दल व डेटा संरक्षण",
    aboutTitle: "विश्वास, गोपनीयता आणि उत्तरदायित्वासाठी निर्मित",
    aboutDesc:
      "समाधानसेतू तुमचा मूळ मजकूर जतन करते, संवेदनशील प्रकरणांत ओळख लपवते आणि कोणतीही तक्रार परस्पर हटवत नाही.",
    trust1Title: "बहुभाषिक सुविधा",
    trust1Desc: "इंग्रजी, हिंदी किंवा मराठीत तक्रार नोंदवा. मूळ मजकूर जसाच्या तसा राहतो.",
    trust2Title: "गोपनीयता व संवेदनशील काळजी",
    trust2Desc: "संवेदनशील श्रेणींमध्ये ओळख आपोआप गोपनीय ठेवली जाते आणि मानवी तपासणी अनिवार्य असते.",
    trust3Title: "स्वतंत्र ट्रॅकिंग",
    trust3Desc: "घटना गटातही प्रत्येक नागरिकाला स्वतंत्र तक्रार आयडी आणि ऑडिट नोंद मिळते.",
    faqTitle: "वारंवार विचारले जाणारे प्रश्न",
    faqSubtitle: "समाधानसेतू वापरणाऱ्या नागरिकांसाठी स्पष्ट उत्तरे.",
    bottomPrompt: "तक्रार नोंदवायची आहे किंवा विभागीय अधिकारी कार्यक्षेत्र उघडायचे आहे का?",
    bottomCitizenCta: "नागरिक पोर्टल उघडा",
    bottomStaffCta: "स्टाफ / अधिकारी लॉगिन",
    illusPill: "६-एजंट धोरण-पडताळलेले वाटप",
    illusHub: "समाधानसेतू नागरी प्रशासन केंद्र",
    illusCare: "मानवी-पडताळलेली देखरेख",
  },
};

export const PROFILE_COPY: Record<
  LangCode,
  {
    pageTitle: string;
    pageSubtitle: string;
    overviewDesc: string;
    uploadPhoto: string;
    changePhoto: string;
    removePhoto: string;
    savePhoto: string;
    cancelPhoto: string;
    photoHint: string;
    deptLabel: string;
    empCodeLabel: string;
    positionLabel: string;
    memberSinceLabel: string;
    personalTitle: string;
    personalSubtitle: string;
    firstName: string;
    lastName: string;
    emailAddress: string;
    phoneNumber: string;
    preferredLang: string;
    saveChanges: string;
    savingChanges: string;
    readOnlyNote: string;
    passwordTitle: string;
    passwordSubtitle: string;
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
    updatePassword: string;
    updatingPassword: string;
    firstTimePasswordHint: string;
    strengthLabel: string;
    sessionsTitle: string;
    sessionsSubtitle: string;
    currentSessionBadge: string;
    signOutOthers: string;
    revokeSession: string;
    noOtherSessions: string;
    securitySummaryTitle: string;
    lastLoginLabel: string;
    lastPasswordLabel: string;
    accountStatusLabel: string;
    twoFactorLabel: string;
    permissionsLabel: string;
    readOnlySupervisoryNotice: string;
  }
> = {
  en: {
    pageTitle: "My Profile",
    pageSubtitle: "Manage your account details and security.",
    overviewDesc:
      "Authorized civic governance account. Role, department assignment, and privileges are managed centrally.",
    uploadPhoto: "Upload Photo",
    changePhoto: "Change Photo",
    removePhoto: "Remove",
    savePhoto: "Save Photo",
    cancelPhoto: "Cancel",
    photoHint: "JPG, PNG, or WebP up to 2 MB.",
    deptLabel: "Department",
    empCodeLabel: "Employee / Staff Code",
    positionLabel: "Position",
    memberSinceLabel: "Member Since",
    personalTitle: "Personal Information",
    personalSubtitle: "Update your contact details and portal language preferences.",
    firstName: "First Name",
    lastName: "Last Name",
    emailAddress: "Email Address",
    phoneNumber: "Phone Number",
    preferredLang: "Preferred Language",
    saveChanges: "Save Changes",
    savingChanges: "Saving Changes...",
    readOnlyNote:
      "Role, staff code, department assignment, and approval status are administratively controlled and read-only.",
    passwordTitle: "Password & Security",
    passwordSubtitle: "Protect your internal portal access with a strong password.",
    currentPassword: "Current Password",
    newPassword: "New Password",
    confirmPassword: "Confirm New Password",
    updatePassword: "Update Password",
    updatingPassword: "Updating Password...",
    firstTimePasswordHint:
      "No password is set on this demo account yet. Leave Current Password blank or enter an admin reset code to set your initial password.",
    strengthLabel: "Password Strength",
    sessionsTitle: "Active Sessions",
    sessionsSubtitle: "Review browsers and devices currently signed in to your account.",
    currentSessionBadge: "Current Session",
    signOutOthers: "Sign out all other sessions",
    revokeSession: "Revoke",
    noOtherSessions: "Only your current session is active.",
    securitySummaryTitle: "Account Security Overview",
    lastLoginLabel: "Last Successful Login",
    lastPasswordLabel: "Last Password Change",
    accountStatusLabel: "Account Status",
    twoFactorLabel: "Two-Factor Authentication",
    permissionsLabel: "Assigned Operational Permissions",
    readOnlySupervisoryNotice:
      "Supervisory Mode (Read-Only): Profile editing, avatar changes, password updates, and session revocation are disabled while inspecting another officer's workspace.",
  },
  hi: {
    pageTitle: "मेरी प्रोफ़ाइल",
    pageSubtitle: "अपने खाते का विवरण और सुरक्षा सेटिंग्स प्रबंधित करें।",
    overviewDesc:
      "अधिकृत नागरिक प्रशासन खाता। भूमिका, विभाग आवंटन और विशेषाधिकार केंद्रीय रूप से प्रबंधित होते हैं।",
    uploadPhoto: "फ़ोटो अपलोड करें",
    changePhoto: "फ़ोटो बदलें",
    removePhoto: "हटाएं",
    savePhoto: "फ़ोटो सहेजें",
    cancelPhoto: "रद्द करें",
    photoHint: "JPG, PNG या WebP (अधिकतम 2 MB)।",
    deptLabel: "विभाग",
    empCodeLabel: "कर्मचारी / स्टाफ कोड",
    positionLabel: "पद",
    memberSinceLabel: "सदस्यता तिथि",
    personalTitle: "व्यक्तिगत जानकारी",
    personalSubtitle: "अपना संपर्क विवरण और पोर्टल भाषा प्राथमिकता अपडेट करें।",
    firstName: "पहला नाम",
    lastName: "उपनाम",
    emailAddress: "ईमेल पता",
    phoneNumber: "फ़ोन नंबर",
    preferredLang: "पसंदीदा भाषा",
    saveChanges: "परिवर्तन सहेजें",
    savingChanges: "सहेजा जा रहा है...",
    readOnlyNote:
      "भूमिका, स्टाफ कोड, विभाग आवंटन और खाता स्थिति प्रशासनिक रूप से नियंत्रित हैं और केवल पढ़ने योग्य हैं।",
    passwordTitle: "पासवर्ड और सुरक्षा",
    passwordSubtitle: "मज़बूत पासवर्ड से अपने आंतरिक पोर्टल की सुरक्षा बढ़ाएं।",
    currentPassword: "वर्तमान पासवर्ड",
    newPassword: "नया पासवर्ड",
    confirmPassword: "नए पासवर्ड की पुष्टि करें",
    updatePassword: "पासवर्ड अपडेट करें",
    updatingPassword: "अपडेट हो रहा है...",
    firstTimePasswordHint:
      "इस डेमो खाते पर अभी कोई पासवर्ड सेट नहीं है। प्रारंभिक पासवर्ड सेट करने के लिए वर्तमान पासवर्ड खाली छोड़ें।",
    strengthLabel: "पासवर्ड क्षमता",
    sessionsTitle: "सक्रिय सत्र",
    sessionsSubtitle: "आपके खाते से लॉग इन किए गए ब्राउज़र और डिवाइस की समीक्षा करें।",
    currentSessionBadge: "वर्तमान सत्र",
    signOutOthers: "अन्य सभी सत्र बंद करें",
    revokeSession: "निरस्त करें",
    noOtherSessions: "केवल आपका वर्तमान सत्र ही सक्रिय है।",
    securitySummaryTitle: "खाता सुरक्षा सारांश",
    lastLoginLabel: "अंतिम सफल लॉगिन",
    lastPasswordLabel: "अंतिम पासवर्ड परिवर्तन",
    accountStatusLabel: "खाता स्थिति",
    twoFactorLabel: "द्वि-चरणीय प्रमाणीकरण",
    permissionsLabel: "सौंपे गए परिचालन अधिकार",
    readOnlySupervisoryNotice:
      "पर्यवेक्षी मोड (केवल पढ़ने के लिए): किसी अन्य अधिकारी के कार्यक्षेत्र को देखते समय प्रोफ़ाइल संपादन और पासवर्ड बदलाव अक्षम हैं।",
  },
  mr: {
    pageTitle: "माझी प्रोफाइल",
    pageSubtitle: "तुमच्या खात्याचा तपशील आणि सुरक्षा व्यवस्थापित करा.",
    overviewDesc:
      "अधिकृत नागरी प्रशासन खाते. भूमिका, विभाग वाटप आणि अधिकार केंद्रीय स्तरावरून नियंत्रित केले जातात.",
    uploadPhoto: "फोटो अपलोड करा",
    changePhoto: "फोटो बदला",
    removePhoto: "काढा",
    savePhoto: "फोटो जतन करा",
    cancelPhoto: "रद्द करा",
    photoHint: "JPG, PNG किंवा WebP (कमाल 2 MB).",
    deptLabel: "विभाग",
    empCodeLabel: "कर्मचारी / स्टाफ कोड",
    positionLabel: "पद",
    memberSinceLabel: "सदस्यत्व दिनांक",
    personalTitle: "वैयक्तिक माहिती",
    personalSubtitle: "तुमचा संपर्क तपशील आणि पोर्टल भाषेची निवड अद्यतनित करा.",
    firstName: "पहिले नाव",
    lastName: "आडनाव",
    emailAddress: "ईमेल पत्ता",
    phoneNumber: "फोन नंबर",
    preferredLang: "प्राधान्य भाषा",
    saveChanges: "बदल जतन करा",
    savingChanges: "जतन केले जात आहे...",
    readOnlyNote:
      "भूमिका, स्टाफ कोड, विभाग वाटप आणि खाते स्थिती प्रशासकीय नियंत्रणाखाली असून केवळ पाहण्यायोग्य आहेत.",
    passwordTitle: "पासवर्ड आणि सुरक्षा",
    passwordSubtitle: "मजबूत पासवर्ड वापरून तुमच्या अंतर्गत पोर्टल प्रवेशाचे संरक्षण करा.",
    currentPassword: "सध्याचा पासवर्ड",
    newPassword: "नवीन पासवर्ड",
    confirmPassword: "नवीन पासवर्डची पुष्टी करा",
    updatePassword: "पासवर्ड अद्यतनित करा",
    updatingPassword: "अद्यतनित होत आहे...",
    firstTimePasswordHint:
      "या डेमो खात्यावर अद्याप पासवर्ड सेट केलेला नाही. प्रारंभिक पासवर्ड सेट करण्यासाठी सध्याचा पासवर्ड रिकामा सोडा.",
    strengthLabel: "पासवर्ड मजबुती",
    sessionsTitle: "सक्रिय सत्रे",
    sessionsSubtitle: "तुमच्या खात्यावर साइन इन असलेले ब्राउझर आणि डिव्हाइस तपासा.",
    currentSessionBadge: "सध्याचे सत्र",
    signOutOthers: "इतर सर्व सत्रे बंद करा",
    revokeSession: "रद्द करा",
    noOtherSessions: "फक्त तुमचे सध्याचे सत्र सक्रिय आहे.",
    securitySummaryTitle: "खाते सुरक्षा सारांश",
    lastLoginLabel: "शेवटचे यशस्वी लॉगिन",
    lastPasswordLabel: "शेवटचा पासवर्ड बदल",
    accountStatusLabel: "खाते स्थिती",
    twoFactorLabel: "द्वि-स्तरीय पडताळणी",
    permissionsLabel: "दिलेले कार्यरत अधिकार",
    readOnlySupervisoryNotice:
      "पर्यवेक्षी मोड (केवळ वाचन): इतर अधिकाऱ्याचे कार्यक्षेत्र पाहताना प्रोफाइल संपादन व पासवर्ड बदल अक्षम केले आहेत.",
  },
};

/**
 * Formats a public counter as an approximate 50-step floor with a trailing '+'
 * (e.g., 835 -> "800+", 499 -> "450+") so exact DB counts aren't exposed publicly.
 */
export function formatApproxPlus(count: number, minFloor: number): string {
  const bucket = Math.floor(count / 50) * 50;
  return `${Math.max(minFloor, bucket).toLocaleString("en-IN")}+`;
}
