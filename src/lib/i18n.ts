export type LangCode = "en" | "hi" | "mr";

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
    analyzeBtn: "Review & Structure Complaint",
    analyzingBtn: "Analyzing with SamadhanSetu AI...",
    reviewTitle: "Review & Confirm Structured Complaint",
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
    analyzeBtn: "समीक्षा और वर्गीकरण देखें",
    analyzingBtn: "समाधानसेतु एआई जांच कर रहा है...",
    reviewTitle: "संरचित शिकायत की समीक्षा करें और पुष्टि करें",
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
    analyzeBtn: "तपासणी आणि वर्गीकरण पहा",
    analyzingBtn: "समाधानसेतू एआय तपासणी करत आहे...",
    reviewTitle: "संरचित तक्रारीचे पुनरावलोकन आणि पुष्टी करा",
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
    minCharsHint: "पूर्ण एआय तपासणीसाठी किमान 15 अक्षरे लिहा",
    liveAiBadge: "थेट एआय तपासणी सूचना",
    liveAiIdleHint: "थेट श्रेणी, विभाग आणि प्राधान्य ओळख पाहण्यासाठी तुमची तक्रार लिहिण्यास सुरुवात करा (12+ अक्षरे).",
    applyLocationHint: "ओळखलेले ठिकाण वापरा",
    locationTip: "ठिकाण रिकामे ठेवता येते, पण तालुका व ठिकाण दिल्यास पाठपुराव्याचा विलंब टळतो.",
    namePlaceholder: "तुमचे पूर्ण नाव लिहा (पर्यायी)",
    contactPlaceholder: "10-अंकी मोबाईल नंबर किंवा ईमेल (पर्यायी)",
    contactValidPhone: "योग्य मोबाईल नंबर स्वरूप",
    contactValidEmail: "योग्य ईमेल पत्ता स्वरूप",
    contactInvalidError: "कृपया वैध 10-अंकी फोन नंबर किंवा ईमेल टाका, किंवा रिकामे ठेवा.",
    uploadHint: "फाइल्स येथे ड्रॅग आणि ड्रॉप करा, किंवा निवडण्यासाठी क्लिक करा",
    uploadRestrictions: "फक्त JPG, PNG, किंवा PDF • कमाल 5 MB प्रति फाइल (5 फाइल्सपर्यंत)",
    aiCardTitle: "स्मार्ट एआय सहाय्य",
    aiCardSubtitle: "20 विभाग आणि 30 नागरी श्रेणींमध्ये धोरण-आधारित थेट तपासणी.",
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
    stageFill: "1. तपशील भरा",
    stageReview: "2. एआय पडताळणी",
    stageDone: "3. नोंदणी पूर्ण",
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
