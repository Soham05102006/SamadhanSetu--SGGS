export type LangCode = "en" | "hi" | "mr";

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
    talukaLabel: string;
    localityLabel: string;
    localityPlaceholder: string;
    nameLabel: string;
    contactLabel: string;
    attachLabel: string;
    analyzeBtn: string;
    reviewTitle: string;
    confirmBtn: string;
    backEditBtn: string;
    trackTitle: string;
    trackPlaceholder: string;
    trackBtn: string;
    demoBanner: string;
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
    voiceUnsupported: "Voice input is not supported in this browser; please type your complaint.",
    talukaLabel: "Taluka (Nanded District)",
    localityLabel: "Village / Ward / Landmark",
    localityPlaceholder: "e.g., Vazirabad, Kinwat Town, CIDCO",
    nameLabel: "Your Name (Optional; hidden automatically for sensitive cases)",
    contactLabel: "Contact Phone / Email (Optional, demo only)",
    attachLabel: "Attach Photos or PDFs (Optional)",
    analyzeBtn: "Review & Structure Complaint",
    reviewTitle: "Review & Confirm Structured Complaint",
    confirmBtn: "Confirm & Submit Grievance",
    backEditBtn: "Edit Details",
    trackTitle: "Track Your Grievance",
    trackPlaceholder: "Enter Grievance ID (e.g., GRV-00001)",
    trackBtn: "Track Case",
    demoBanner:
      "Hackathon Demo Mode: Synthetic Nanded district data & mocked department dispatch channels. No real government systems are contacted.",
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
    voiceUnsupported: "इस ब्राउज़र में वॉइस इनपुट उपलब्ध नहीं है; कृपया टाइप करें।",
    talukaLabel: "तालुका (नांदेड़ जिला)",
    localityLabel: "गाँव / वार्ड / स्थान",
    localityPlaceholder: "जैसे: वजीराबाद, किनवट टाउन, सिडको",
    nameLabel: "आपका नाम (वैकल्पिक; संवेदनशील मामलों में गोपनीय रखा जाएगा)",
    contactLabel: "संपर्क नंबर / ईमेल (वैकल्पिक, केवल डेमो)",
    attachLabel: "फोटो या पीडीएफ संलग्न करें (वैकल्पिक)",
    analyzeBtn: "समीक्षा और वर्गीकरण देखें",
    reviewTitle: "संरचित शिकायत की समीक्षा करें और पुष्टि करें",
    confirmBtn: "पुष्टि करें और शिकायत दर्ज करें",
    backEditBtn: "विवरण बदलें",
    trackTitle: "अपनी शिकायत की स्थिति देखें",
    trackPlaceholder: "शिकायत आईडी दर्ज करें (जैसे GRV-00001)",
    trackBtn: "स्थिति देखें",
    demoBanner:
      "हैकथॉन डेमो मोड: यह सिंथेटिक डेटा और मॉक डिस्पैच का उपयोग करता है। किसी वास्तविक सरकारी सिस्टम से संपर्क नहीं किया जाता।",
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
    voiceUnsupported: "या ब्राउझरमध्ये व्हॉइस इनपुट उपलब्ध नाही; कृपया टाइप करा.",
    talukaLabel: "तालुका (नांदेड जिल्हा)",
    localityLabel: "गाव / प्रभाग / ठिकाण",
    localityPlaceholder: "उदा. वजिराबाद, किनवट टाऊन, सिडको",
    nameLabel: "तुमचे नाव (पर्यायी; संवेदनशील प्रकरणांत गोपनीय ठेवले जाईल)",
    contactLabel: "संपर्क क्रमांक / ईमेल (पर्यायी, फक्त डेमो)",
    attachLabel: "फोटो किंवा पीडीएफ जोडा (पर्यायी)",
    analyzeBtn: "तपासणी आणि वर्गीकरण पहा",
    reviewTitle: "संरचित तक्रारीचे पुनरावलोकन आणि पुष्टी करा",
    confirmBtn: "पुष्टी करा आणि तक्रार नोंदवा",
    backEditBtn: "तपशील बदला",
    trackTitle: "तुमच्या तक्रारीची स्थिती पहा",
    trackPlaceholder: "तक्रार आयडी टाका (उदा. GRV-00001)",
    trackBtn: "स्थिती पहा",
    demoBanner:
      "हॅकाथॉन डेमो मोड: सिंथेटिक डेटा आणि मॉक डिस्पॅच वापरले आहे. कोणत्याही प्रत्यक्ष सरकारी प्रणालीशी संपर्क साधला जात नाही.",
  },
};

