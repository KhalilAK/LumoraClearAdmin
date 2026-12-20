// Everything the Edit page can change. Keys must match the LumoraClear app:
// screens and text in app/Context/PageContentContext.tsx, colors in
// app/theme/colors.ts, box style in app/Context/CardStyleContext.tsx.
// backend/src/routes/pageContent.js checks the same text keys when saving.

export interface Field {
  key: string;
  label: string;
}

export interface Screen {
  title: string;
  fields: Field[];
}

const PASSWORD_RULES: Field[] = [1, 2, 3, 4, 5].map((n) => ({ key: `passwordReq${n}`, label: `Password rule ${n}` }));

export const SCREENS: Record<string, Screen> = {
  dashboard: {
    title: "Home",
    fields: [
      { key: "title", label: "Page title" },
      { key: "totalDueTitle", label: "Total due: title" },
      { key: "totalDueSubtitle", label: "Total due: subtitle" },
      { key: "viewBreakdownButton", label: "Total due: breakdown button" },
      { key: "upcomingTitle", label: "Upcoming bills: title" },
      { key: "potentialErrorsTitle", label: "Bill check: title" },
      { key: "potentialErrorsAllClear", label: "Bill check: all clear message" },
      { key: "potentialErrorsMessage", label: "Bill check: warning message" },
      { key: "potentialErrorsExplanation", label: "Bill check: explanation message" },
      { key: "potentialErrorsButton", label: "Bill check: button" },
      { key: "benefitsBudTitle", label: "Ask Benefits Bud: title" },
      { key: "spendingTitle", label: "Spending: title" },
      { key: "recentBillsTitle", label: "Recent bills: title" },
      { key: "recentBillsAddButton", label: "Recent bills: add button" },
      { key: "recentBillsViewAllButton", label: "Recent bills: view all button" },
      { key: "recentBillsEmptyMessage", label: "Recent bills: empty message" },
      { key: "connectPayerButton", label: "Connect insurance: button" },
      { key: "connectPayerMaybeLater", label: "Connect insurance: maybe later" },
    ],
  },
  bills: {
    title: "Bills",
    fields: [
      { key: "title", label: "Page title" },
      { key: "emptyMessage", label: "Empty message" },
      { key: "filterEmptyMessage", label: "Nothing matches the filter message" },
      { key: "serviceDateLabel", label: "Service date label" },
      { key: "potentialIssueTitle", label: "Possible issue: title" },
      { key: "potentialIssueMessage", label: "Possible issue: message" },
      { key: "reviewBillButton", label: "Review bill button" },
      { key: "syncErrorTitle", label: "Sync error: title" },
      { key: "syncErrorFallbackMessage", label: "Sync error: message" },
    ],
  },
  plans: {
    title: "Plans",
    fields: [
      { key: "title", label: "Page title" },
      { key: "emptyMessage", label: "Empty message" },
      { key: "memberIdLabel", label: "Member ID label" },
      { key: "planTypeLabel", label: "Plan type label" },
      { key: "deductibleProgressLabel", label: "Deductible progress label" },
      { key: "primaryCopayLabel", label: "Primary copay label" },
      { key: "specialistCopayLabel", label: "Specialist copay label" },
      { key: "coinsuranceLabel", label: "Coinsurance label" },
      { key: "outOfPocketLabel", label: "Out of pocket label" },
      { key: "viewDetailsButton", label: "View details button" },
      { key: "syncErrorTitle", label: "Sync error: title" },
      { key: "syncErrorFallbackMessage", label: "Sync error: message" },
      { key: "deletePlanModalTitle", label: "Delete plan popup: title" },
      { key: "deletePlanConfirmLabel", label: "Delete plan popup: confirm button" },
    ],
  },
  profileTabs: {
    title: "Account settings",
    fields: [
      { key: "title", label: "Page title" },
      { key: "subtitle", label: "Page subtitle" },
      { key: "settingsSectionTitle", label: "Settings box title" },
      { key: "tabProfile", label: "Profile row" },
      { key: "tabInsurance", label: "Insurance row" },
      { key: "tabBills", label: "Bills row" },
      { key: "tabNotifications", label: "Notifications row" },
      { key: "tabTheme", label: "Theme row" },
      { key: "moreSectionTitle", label: "More box title" },
      { key: "tabRateReview", label: "Rate & Review row" },
    ],
  },
  profile: {
    title: "Profile",
    fields: [
      { key: "title", label: "Page title" },
      { key: "subtitle", label: "Page subtitle" },
      { key: "personalInfoSectionTitle", label: "Personal info title" },
      { key: "contactInfoSectionTitle", label: "Contact info title" },
      { key: "logoutButton", label: "Log out button" },
      { key: "deleteAccountButton", label: "Delete account button" },
    ],
  },
  profileBills: {
    title: "Bill settings",
    fields: [
      { key: "title", label: "Page title" },
      { key: "subtitle", label: "Page subtitle" },
      { key: "sectionTitle", label: "Box title" },
      { key: "autoBillsLabel", label: "Auto-update label" },
      { key: "autoBillsDescription", label: "Auto-update description" },
      { key: "autoBillsEnabledMessage", label: "Auto-update turned on message" },
    ],
  },
  profileNotifications: {
    title: "Notifications",
    fields: [
      { key: "title", label: "Page title" },
      { key: "subtitle", label: "Page subtitle" },
      { key: "sectionTitle", label: "Box title" },
      { key: "emailTitle", label: "Email: title" },
      { key: "emailSubtitle", label: "Email: subtitle" },
      { key: "pushTitle", label: "Push: title" },
      { key: "pushSubtitle", label: "Push: subtitle" },
    ],
  },
  profileTheme: {
    title: "Theme",
    fields: [
      { key: "title", label: "Page title" },
      { key: "subtitle", label: "Page subtitle" },
      { key: "sectionTitle", label: "Box title" },
      { key: "modeLabel", label: "Mode label" },
      { key: "modeDescription", label: "Mode description" },
      { key: "systemLabel", label: "System option" },
      { key: "lightLabel", label: "Light option" },
      { key: "darkLabel", label: "Dark option" },
    ],
  },
  profileReview: {
    title: "Rate & Review",
    fields: [
      { key: "title", label: "Page title" },
      { key: "subtitle", label: "Page subtitle" },
      { key: "ratingSectionTitle", label: "Rating: title" },
      { key: "ratingSectionSubtitle", label: "Rating: subtitle" },
      { key: "descriptionPlaceholder", label: "Review box hint" },
      { key: "submitButton", label: "Submit button" },
      { key: "storeSectionTitle", label: "App store: title" },
      { key: "storeSectionDescription", label: "App store: description" },
      { key: "appStoreButton", label: "App store: button" },
    ],
  },
  login: {
    title: "Log in",
    fields: [
      { key: "emailLabel", label: "Email label" },
      { key: "emailPlaceholder", label: "Email hint" },
      { key: "passwordLabel", label: "Password label" },
      { key: "passwordPlaceholder", label: "Password hint" },
      { key: "loginButton", label: "Log in button" },
      { key: "forgotPasswordLink", label: "Forgot password link" },
      { key: "socialDividerText", label: "Social login divider" },
      { key: "signUpButton", label: "Sign up link" },
    ],
  },
  signup: {
    title: "Sign up",
    fields: [
      { key: "step1Label", label: "Step 1 title" },
      { key: "step2Label", label: "Step 2 title" },
      { key: "step3Label", label: "Step 3 title" },
      { key: "firstNameLabel", label: "First name label" },
      { key: "lastNameLabel", label: "Last name label" },
      { key: "dobLabel", label: "Date of birth label" },
      { key: "emailLabel", label: "Email label" },
      { key: "phoneLabel", label: "Phone label" },
      { key: "passwordLabel", label: "Password label" },
      { key: "confirmPasswordLabel", label: "Confirm password label" },
      ...PASSWORD_RULES,
      { key: "continueButton", label: "Continue button" },
      { key: "backButton", label: "Back button" },
      { key: "signUpButton", label: "Sign up button" },
      { key: "alreadyHaveAccountLink", label: "Already have an account text" },
    ],
  },
  forgotPassword: {
    title: "Forgot password",
    fields: [
      { key: "phoneLabel", label: "Phone label" },
      { key: "sendCodeButton", label: "Send code button" },
      { key: "cancelButton", label: "Cancel button" },
      { key: "noPhoneLink", label: "No phone link" },
    ],
  },
  verifyCode: {
    title: "Verify code",
    fields: [
      { key: "codeLabel", label: "Code label" },
      { key: "approveButton", label: "Approve button" },
      { key: "cancelButton", label: "Cancel button" },
    ],
  },
  updatePassword: {
    title: "New password",
    fields: [
      { key: "newPasswordLabel", label: "New password label" },
      { key: "confirmPasswordLabel", label: "Confirm password label" },
      { key: "updateButton", label: "Update button" },
      { key: "cancelButton", label: "Cancel button" },
      ...PASSWORD_RULES,
    ],
  },
};

export const COLOR_GROUPS: { title: string; fields: Field[] }[] = [
  {
    title: "Brand",
    fields: [
      { key: "baseColor", label: "Brand color" },
      { key: "buttonColor", label: "Buttons" },
      { key: "tint", label: "Tint (rarely used)" },
    ],
  },
  {
    title: "Backgrounds",
    fields: [
      { key: "background", label: "Page" },
      { key: "secondaryBackground", label: "Page, bottom of the fade" },
      { key: "boxBackground", label: "Boxes" },
      { key: "shadow", label: "Shadow" },
    ],
  },
  {
    title: "Text",
    fields: [
      { key: "text", label: "Main text" },
      { key: "secondaryText", label: "Lighter text" },
      { key: "invertText", label: "Text on buttons" },
    ],
  },
  {
    title: "Status",
    fields: [
      { key: "paid", label: "Paid" },
      { key: "pending", label: "Pending" },
      { key: "error", label: "Error" },
      { key: "errorLightLight", label: "Error background" },
    ],
  },
];

export const COLOR_LABELS = Object.fromEntries(COLOR_GROUPS.flatMap((group) => group.fields.map((f) => [f.key, f.label])));

export const BOX_COLORS: Field[] = [
  { key: "borderColor", label: "Border color" },
  { key: "shadowColor", label: "Shadow color" },
];

export const BOX_SLIDERS: (Field & { min: number; max: number; step: number })[] = [
  { key: "borderRadius", label: "Rounded corners", min: 0, max: 50, step: 1 },
  { key: "borderWidth", label: "Border thickness", min: 0, max: 10, step: 1 },
  { key: "shadowOpacity", label: "Shadow strength", min: 0, max: 1, step: 0.01 },
  { key: "shadowRadius", label: "Shadow blur", min: 0, max: 30, step: 1 },
  { key: "shadowOffsetX", label: "Shadow left or right", min: -20, max: 20, step: 1 },
  { key: "shadowOffsetY", label: "Shadow up or down", min: -20, max: 20, step: 1 },
  { key: "elevation", label: "Shadow on Android", min: 0, max: 24, step: 1 },
];

export const DEFAULT_BOX = {
  light: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#0f172a0d",
    shadowColor: "#0f172a",
    shadowOpacity: 0.06,
    shadowRadius: 16,
    shadowOffsetX: 0,
    shadowOffsetY: 6,
    elevation: 2,
  },
  dark: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#ffffff14",
    shadowColor: "#000000",
    shadowOpacity: 0,
    shadowRadius: 16,
    shadowOffsetX: 0,
    shadowOffsetY: 6,
    elevation: 0,
  },
};

// Lists whose order can change, by the screen they're on. Only the items named
// here can be moved; the app pins or ignores anything else in a saved order.
export const ORDERS: Record<string, { key: string; items: Record<string, string>; itemForText?: Record<string, string> }> = {
  dashboard: {
    key: "dashboard",
    items: {
      upcomingBills: "Upcoming bills",
      potentialErrors: "Bill check",
      benefitsBud: "Ask Benefits Bud",
      spendingChart: "Spending",
      recentBills: "Recent bills",
    },
  },
  profileTabs: {
    key: "profileTabs",
    items: {
      Profile: "Profile",
      Insurance: "Insurance",
      Bills: "Bills",
      Notifications: "Notifications",
      Theme: "Theme",
    },
    itemForText: {
      tabProfile: "Profile",
      tabInsurance: "Insurance",
      tabBills: "Bills",
      tabNotifications: "Notifications",
      tabTheme: "Theme",
    },
  },
};
