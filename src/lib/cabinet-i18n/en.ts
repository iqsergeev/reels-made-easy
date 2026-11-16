/** Cabinet texts in English. Typed as CabinetDict: a missing or extra key fails tsc. */
import type { CabinetDict } from "./ru";
import { DEMO_LIMIT_MESSAGE, parseDemoOverflowMessage } from "../demo-limit";

const plural = (n: number, one: string, many: string) => (Math.abs(n) === 1 ? one : many);
const reelWord = (n: number) => plural(n, "reel", "reels");
const backingWord = (n: number) => plural(n, "clip", "clips");

/** Name of regular reels (a reel on the client's own video): one place for the whole dashboard. */
const REGULAR_KIND = "On your video";
const REGULAR_KIND_ONE = "Reel on your video";

/** Server functions answer in Russian. Known messages are shown in English. */
const SERVER_ERRORS: Record<string, string> = {
  "Публикация доступна по подписке.": "Publishing is available with a subscription.",
  "Подключи свой Instagram, чтобы публиковать по расписанию.":
    "Connect your Instagram to publish on schedule.",
  "Не получилось отключить Instagram. Попробуй ещё раз.":
    "Couldn't disconnect Instagram. Try again.",
  "Публикация ещё не настроена.": "Publishing isn't set up yet.",
  "Ролики не найдены.": "Reels not found.",
  "Сервис публикации не ответил. Попробуй позже.":
    "The publishing service didn't respond. Try again later.",
  "Нет подключённого аккаунта TikTok или Instagram.":
    "No TikTok or Instagram account is connected.",
  "Не удалось подтвердить владельца загруженных видео.":
    "Couldn't verify the owner of the uploaded videos.",
  "Не удалось проверить тариф. Попробуй ещё раз.": "Couldn't check your plan. Please try again.",
  "Не удалось поставить партию в очередь. Попробуй ещё раз.":
    "Couldn't queue the batch. Please try again.",
  "Видео загружены, но не удалось создать партию. Попробуй ещё раз.":
    "Videos are uploaded, but the batch couldn't be created. Please try again.",
  [DEMO_LIMIT_MESSAGE]:
    "Your demo is over: the three free clips have been used. Subscribe to keep making reels.",
  "Оплата временно недоступна": "Payments are temporarily unavailable",
  "Оплата скоро откроется": "Payments will open soon",
  "С этой почтой оплатить нельзя. Укажи другую почту.":
    "This email can't be used for payment. Please use another email.",
  "Не удалось создать оплату, попробуй ещё раз": "Couldn't create the payment, please try again",
  "Сервис сейчас занят, попробуй через минуту": "The service is busy, try again in a minute",
  "Не получилось разобрать скриншоты. Попробуй другие или выбери нишу вручную.":
    "Couldn't read the screenshots. Try other ones or pick a niche manually.",
};

export const en: CabinetDict = {
  locale: "en-US",
  mb: "MB",
  words: {
    reel: reelWord,
    backing: backingWord,
    backingGen: backingWord,
    batch: (n) => plural(n, "batch", "batches"),
  },
  meta: {
    title: "Clever Reels — your dashboard",
  },
  niches: {
    expert: {
      label: "Expert / consultant",
      sampleHook: "Clients don't pay for the hour. Here's what for",
      placeholders: ["Consulting on…", "Founders who…"],
    },
    beauty: {
      label: "Beauty & skincare",
      sampleHook: "This skincare mistake adds five years",
      placeholders: ["Skincare and treatments", "Women 30–45 who…"],
    },
    realty: {
      label: "Real estate",
      sampleHook: "40 viewings, no buyer. Here's why",
      placeholders: ["Apartment search", "Families who are moving"],
    },
    auto: {
      label: "Cars",
      sampleHook: "Skip this mileage, even if it's cheap",
      placeholders: ["Used car inspection", "People afraid of buying a crashed car"],
    },
    fitness: {
      label: "Fitness & nutrition",
      sampleHook: "Eating after 6pm isn't why you gain weight",
      placeholders: ["Meal plans", "People who lost weight and gained it back"],
    },
    food: {
      label: "Cafés & food",
      sampleHook: "Why home coffee never tastes like a café's",
      placeholders: ["Coffee shop by the station", "People who work nearby"],
    },
  },
  defaultPlaceholders: ["For example: nutrition coaching", "For example: women 30–45"],
  periods: {
    week: { label: "1 week", short: "a week" },
    two: { label: "2 weeks", short: "2 weeks" },
    month: { label: "1 month", short: "a month" },
  },

  page: {
    nicheHeader: (label) => `Niche: ${label}`,
    nicheNone: "not selected",
    loading: "Loading your dashboard…",
    loadErrorTitle: "Couldn't load your dashboard.",
    loadErrorText: "Check your connection and try again.",
    retry: "Retry",
    lastFailed: "The last batch failed. Please upload the videos again.",
    inWork: (n) => `In progress: ${n}`,
    toReady: "← To ready reels",
    stillInWork: (n) => `Still in progress: ${n}. When the batch is done, the reels will land on the calendar automatically.`,
    look: "View",
    emptyQueueTitle: "Queue is empty",
    uploadVideo: "Upload videos",
    subscribeEyebrow: "Subscription",
    subscribeTitle: (price) => `Full access for ${price} a month`,
  },

  nav: {
    sections: "Dashboard sections",
    reels: "Studio",
    calendar: "Calendar",
    profile: "Profile settings",
    inWorkTitle: "In progress",
    loading: "Loading…",
    queueEmpty: "Queue is empty.",
    readyCount: (n) => ` Ready: ${n} ${plural(n, "batch", "batches")}.`,
    batchesInWork: (n) => `${plural(n, "batch", "batches")} in progress`,
    queued: (n) => `Queued: ${n}`,
    processing: (n) => `Editing: ${n}`,
    ready: (n) => `Ready: ${n}`,
  },

  studio: {
    aria: "Reel type",
    reach: "Reach reels",
    regular: REGULAR_KIND,
    regularOne: REGULAR_KIND_ONE,
    expert: "Expert reels",
    soon: "Soon",
    reachLead: "Your backdrop and a hook on a reach-reel template.",
    regularLead: "A reel on your own video: your backdrop, a hook, and a short description of the offer.",
    expertLead: "You on camera, speaking as an expert. Voice and an avatar will come later.",
    expertTitle: "Expert reels",
    expertBody:
      "A talking-head reel: you speak on camera as an expert. We'll add voice and an avatar soon — this section is on the way.",
  },

  account: {
    trigger: "Account",
    loading: "Loading…",
    settings: "Account settings",
    signOut: "Sign out",
  },

  footer: {
    offer: "Terms of service",
    privacy: "Privacy policy",
  },

  onboard: {
    eyebrow: "Step 1 of 3",
    title: "What's your account about?",
    subtitle: "Pick one way — or skip this step.",
    igConnect: "Connect Instagram",
    igOpening: "Opening Instagram…",
    igReading: "Looking at your profile…",
    igError: "Couldn't connect. Try again or pick another way.",
    shotTitle: "Upload a screenshot",
    aboutTitle: "Write a few words",
    or: "or",
    back: "Back",
    aboutPlaceholder: "For example: I teach women 30+ to cook without sugar",
    sitePlaceholder: "Website, if you have one",
    next: "Next",
    thinking: "Working it out…",
    skip: "Skip",
    errAbout: "Write at least a couple of words",
    errSite: "That doesn't look like a website link — check it or leave the field empty",
    instaLink: "An Instagram link can't be read — connect Instagram or upload a screenshot",
  },

  scan: {
    aria: "Profile screenshot",
    shotAlt: (i) => `Screenshot ${i}`,
    removeShot: (i) => `Remove screenshot ${i}`,
    reading: "Reading your profile…",
    retry: "Try again",
    errNone: "Add at least one screenshot",
    errTooMany: (max) => `No more than ${max} screenshots at a time`,
    errNotImage: "Images only: a screenshot of your profile or insights",
    errTooBig: "File is too large, up to 10 MB",
    errSend: "Couldn't send the screenshots. Please try again.",
  },

  niche: {
    aria: "Niche",
    sectionTitle: "Niche settings",
    sectionLead: "The niche for your next reels and the Instagram account for publishing.",
    title: "Niche",
    none: "Not selected",
    saved: "Saved. The next reels will be made for this niche.",
    reconfigure: "Change niche",
    product: "What you sell",
    productPlaceholder: "For example: nutrition coaching",
    save: "Save",
    cancel: "Cancel",
  },

  igAccount: {
    title: "Instagram account",
    connected: "Connected",
    notConnected: "Not connected",
    connectedNote: "Autoposting goes to this account. The subscription includes one Instagram account.",
  },

  codeWords: {
    title: "Code word",
    single: "One for all",
    perReel: "One per reel",
    none: "No code word",
    placeholder: "GUIDE",
    forReel: (i) => `Code word for reel ${i}`,
    sameAsAll: (w) => `Empty - ${w}`,
    rewardLabel: "What the subscriber gets",
    rewardPlaceholder: "price list",
    rewardHelp: "Goes into the caption: Comment “WORD” - I'll send …",
    rewardForReel: (i) => `What the subscriber gets for reel ${i}`,
    rewardNotReady: "You'll be able to save this field soon.",
  },

  upload: {
    examplesTitle: "Backdrop examples",
    examplesHint:
      "A vertical 5-15 second video with you in the frame, no text, and free space at the top and bottom for the headline.",
    examples: [
      "In the car, gesturing at the camera",
      "Driving",
      "By the car in nature",
      "Emotions on camera",
      "Evening, looking at camera",
    ],
    demoEyebrow: "Step 2 of 3",
    demoTitle: "Upload your clips",
    demoTitleMore: (n) => (n === 1 ? "Add one more clip" : `Add ${n} more clips`),
    title: "New Reels",
    caption: "Upload a vertical video with you in the frame",
    pickFiles: "Choose files",
    count: (n, max) => `${n} of ${max}`,
    errNotSupported: "Use photos (JPG, PNG, WebP) or videos (MP4, MOV)",
    errTooLarge: "Each file can be up to 500 MB.",
    errSession: "Your session has expired. Sign in again and retry the upload.",
    errCreate: "Couldn't create the batch. Check your connection and try again.",
    bytesOf: (loaded, total) => `${loaded} of ${total} MB`,
    errorsCount: (n) => ` · errors: ${n}`,
    addMore: "Add more",
    overall: (p) => `Overall progress: ${p}%`,
    retry: "Retry",
    replace: "Replace",
    replaceFile: (name) => `Replace ${name}`,
    remove: (name) => `Remove ${name}`,
    fileProgress: (name) => `Upload progress for ${name}`,
    fileUploaded: (mb) => `Uploaded · ${mb} MB`,
    fileError: "Error",
    fileQueued: (mb) => `Queued · ${mb} MB`,
    notAllUploaded: "Some files didn't upload. Click Retry next to the failed files or remove them.",
    creating: "Creating the batch…",
    uploading: (done, total) => `Uploading ${done}/${total}…`,
    makeHooks: "Write hooks",
    build: "Build the batch",
    limitMax: (n) => `Up to ${n} files at a time`,
  },

  hooks: {
    eyebrow: "Step 3 of 3 · hooks",
    title: "Hooks for your clips",
    regenerateAll: "Regenerate all",
    templates: "Generation is unavailable right now — we used proven templates for your niche.",
    writing: "Writing a hook…",
    clipLabel: (i, name) => `Clip ${i} · ${name}`,
    captionHint: (call) => `In the post caption: ${call}`,
    another: "Another option",
    confirm: (n) => `Looks good, make ${n} ${reelWord(n)}`,
    replace: "Replace clips",
    errGenerate: "Couldn't write hooks. Please try again.",
    errStart: "Couldn't start editing. Check your connection and try again.",
  },

  queue: {
    building: "Making your reels",
    queued: "Batch is queued",
    batchFrom: (time, n) => `Batch from ${time} · ${n} ${backingWord(n)}`,
    montage: "Editing",
    inQueue: (pos) => `Queued${pos > 1 ? ` · #${pos}` : ""}`,
    refresh: "Refresh",
    uploadMore: "Upload more videos",
  },

  magic: {
    title: "Making your batch",
    aria: "Batch progress",
    sorting: "Sorting clips",
    sortingNote: (n) => `${n} ${backingWord(n)} picked out of 47 files`,
    writing: "Writing niche hooks",
    writingNote: (d, t) => `${d} of ${t} done`,
    editing: "Editing reels",
    editingNote: (d, t) => `${d} of ${t} made`,
    done: "done",
    now: "in progress",
    wait: "waiting",
  },

  ready: {
    eyebrowDemo: "Demo batch",
    title: "Ready reels",
    scheduleFor: "Schedule for:",
    publishAll: "Publish all on schedule",
    pickFile: "Choose file",
    addMoreDemo: (n) => (n === 1 ? "Add one more demo clip" : `Add ${n} more demo clips`),
    failedSome: (n) => `Couldn't send ${n} ${reelWord(n)}. Please try again.`,
    scheduled: (period) => `Scheduled over ${period}.`,
    errSend: "Couldn't send. Please try again.",
    noOutputs: "The batch is done, but the reels didn't load. Click «Refresh» or reload the page.",
    noPreview: "Preview didn't load. Reload the page.",
    download: "Download",
    needInstagram: "Your reels are already on the calendar. To have them go out on Instagram, connect it in profile settings.",
    addedToCalendar: (n) => `${n} ${reelWord(n)} added to the calendar`,
    noSlot: (n) =>
      `${n} ${reelWord(n)} without a date yet: the calendar is full for the next 90 reels. ${n === 1 ? "It will be" : "They will be"} added automatically once a slot frees up. You can download ${n === 1 ? "it" : "them"} now.`,
    openCalendar: "Open calendar",
    calendarHint: "Watch, download or delete a reel in the calendar.",
  },

  memes: {
    cardButton: "Make a reach reel",
    back: "Back to Studio",
    eyebrow: "A format that takes off",
    title: "Reach reels",
    shotTitle: "A shot of you looking at the camera",
    shot: (i) => `shot ${i}`,
    lineTitle: "Line on the first frame",
    lines: [
      "When a client asks “any discount?”",
      "When you promised to post a reel every day",
      "When you open the editor at 11 pm",
      "When you filmed a story and the sound didn't record",
    ],
    ownLine: "Or write your own",
    clipTitle: "Clip for the second shot",
    clips: {
      door: { title: "Door slam", mood: "sharp ending" },
      sigh: { title: "Heavy sigh", mood: "“here we go again”" },
      spill: { title: "Spilled coffee", mood: "it all went wrong" },
      fridge: { title: "Fridge search", mood: "emptiness" },
      phone: { title: "Phone scrolling", mood: "procrastination" },
      joy: { title: "Sudden joy", mood: "it worked" },
    },
    uploadOwn: "Upload your own clip",
    build: (n) => `Make ${n} ${reelWord(n)}`,
    demoNote: "The demo makes one reel with a watermark.",
  },

  autopost: {
    title: "Autoposting",
    connectNeeded: "Connect Instagram to turn autoposting on",
    requirement: "Requires a professional Instagram account (Creator or Business)",
    connect: "Connect Instagram",
    error: "Couldn't open Instagram. Try again.",
    paidUntil: (date) => `Plan active until ${date}`,
    daysLeft: (n) => (n > 0 ? `${n} ${n === 1 ? "day" : "days"} left` : "Expires today"),
    renew: "Renew",
  },

  calendar: {
    title: "Calendar",
    slotsNote: (times) => `${times} Moscow time`,
    slotsAnd: "and",
    changeSlots: "Change times",
    slotsTitle: "Posting times",
    slotsHelp:
      "New reels land on these slots automatically. Upcoming reels that haven't been sent to Instagram yet move to the new time on the same day.",
    slotLabel: (n) => `Slot ${n}`,
    slotsSave: "Save times",
    slotsReset: (times) => `Reset to ${times}`,
    slotsSaved: (moved) =>
      moved ? `Saved. Moved ${moved} ${moved === 1 ? "reel" : "reels"} to the new times.` : "Saved.",
    slotsErrorFormat: "Use the HH:MM format.",
    slotsErrorDuplicate: "Slot times must not repeat.",
    slotsErrorSave: "Couldn't save the times. Please try again.",
    slotsNotReady: "You'll be able to set your own posting times soon. Default slots are used for now.",
    slotsClose: "Close",
    slotsDay: (times) => `Slots: ${times}`,
    empty: "No ready reels yet — they'll show up here on their own.",
    emptyAction: "Make reels",
    autopostHint: "Autoposting is included in the 1,590 ₽ subscription · one Instagram account",
    autopilot: "autopilot on",
    disconnect: "Disconnect Instagram",
    disconnectError: "Couldn't disconnect Instagram. Try again.",
    published: "published",
    scheduled: "scheduled",
    captionLabel: "Caption",
    captionShowMore: "Show more",
    captionShowLess: "Show less",
    codeWordLabel: "Code word",
    codeWordNone: "no code word",
    rewardLabel: "What the subscriber gets",
    captionSave: "Save",
    captionSaving: "Saving…",
    captionSaved: "Saved.",
    captionError: "Couldn't save. Please try again.",
    captionNotReady: "You'll be able to save a custom caption soon. For now only the code word can be changed.",
    captionLockedPublished: "This reel is already published, so the caption and code word can't be changed.",
    captionLockedScheduled: "This reel is already queued in Instagram, so the caption and code word can't be changed.",
    captionLockedPast: "The posting time has already passed, so the caption and code word can't be changed.",
    weekdays: ["M", "T", "W", "T", "F", "S", "S"],
    dayEmpty: "No reels on this day.",
    dayAdd: "Add reels",
    prevMonth: "Previous month",
    nextMonth: "Next month",
    dayLabel: (day, count) => (count ? `${day}, ${count} ${reelWord(count)}` : String(day)),
    typeLegend: "Reel type",
    typeReach: "Reach",
    typeRegular: REGULAR_KIND,
    typeExpert: "Expert",
    watch: "Watch",
    download: "Download",
    delete: "Delete",
    deleteConfirm: "Delete this reel from the calendar? This can't be undone.",
    deleteYes: "Yes, delete",
    deleteNo: "Cancel",
    deleteError: "Couldn't delete. Please try again.",
    deleteLockedScheduled: "This reel is already queued on Instagram and can't be deleted.",
  },

  paywall: {
    aria: "Full access",
    title: "Unlock full access",
    subscriptionLabel: "Subscription",
    includes: (n) => [
      "Reels from your clips, with hooks for your niche",
      `Full batches — ${n} ${reelWord(n)} without a watermark`,
      "Unlimited uploads of new clips",
      "A publishing calendar in the dashboard",
      "Instagram autoposting · one account",
    ],
    perMonth: "a month",
    agreeStart: "I agree to the ",
    offer: "terms of service",
    privacy: "privacy policy",
    agreeEnd: (price) => ` and a monthly charge of ${price}. Cancel any time.`,
    errAgree: "Please agree to the terms and the monthly charge",
    errEmail: "We can't see your account email. Reload the page and try again.",
    customer: "Customer",
    opening: "Opening payment…",
    subscribe: "Subscribe",
    subscribeFor: (price) => `Subscribe for ${price}`,
    seller: "Seller:",
  },

  demoEnded: {
    eyebrow: "Demo is over",
    title: "The next batch comes with a subscription",
  },

  subscribeBar: {
    aria: "Subscription",
    title: "Full access",
    perMonth: "/mo",
    noWatermark: "no watermark",
    button: "Subscribe",
  },

  payment: {
    checking: "Payment received. Unlocking access — this takes a few seconds.",
    ok: "Payment succeeded, your subscription is active. You can make the next batch — in full and without a watermark.",
    next: "Make the next batch",
    failed: "Payment failed — you weren't charged. Try again or choose another method.",
    stuck: (email) =>
      `Payment went through, but access hasn't opened yet. Usually this means you paid with a different email and signed in as ${email ?? "this one"}. Sign in with the email you paid with`,
    support: (contact) => `, or contact us: ${contact}`,
  },

  profile: {
    title: "Profile settings",
    lead: "Niche, Instagram, plan, invites, language and account.",
    planTitle: "Plan",
    planActive: "Full access",
    planDemo: "Demo",
    demoLeft: (n) =>
      n > 0 ? `${n} watermarked demo ${reelWord(n)} left.` : "The demo is used up.",
    referralTitle: "Referral link",
    referralSoon: "Your link for inviting friends will appear here soon.",
    accountTitle: "Account",
    toInstagram: "Connect Instagram",
    toPlan: "Choose a plan",
    instagramGate: "Instagram is connected in your profile settings.",
    planGate: "Plans and payment are in your profile settings.",
    renewGate: (n) => (n > 0 ? `Your plan ends in ${n} ${n === 1 ? "day" : "days"}.` : "Your plan ends today."),
  },

  settings: {
    title: "Settings",
    lead: "Language, sign-in email, password and documents.",
    language: "Язык / Language",
    languageNote: "Applies to the whole dashboard and is saved to your account.",
    russian: "Русский",
    english: "English",
    emailTitle: "Sign-in email",
    current: "Current:",
    pending: "Awaiting confirmation:",
    newEmail: "New email",
    changeEmail: "Change email",
    emailSent: (target, current) =>
      `We sent a link to ${target}. Your email changes once you open it. If a message also arrived at your current address${current ? ` (${current})` : ""}, confirm in both.`,
    passwordTitle: "Password",
    setPasswordTitle: "Set a password",
    noPassword: "You sign in without a password. Set one to sign in with email and password.",
    fromReset: "You came from the email link — choose a new password.",
    currentPassword: "Current password",
    newPassword: "New password",
    passwordPlaceholder: (n) => `At least ${n} characters`,
    repeatPassword: "Repeat new password",
    changePassword: "Change password",
    savePassword: "Save password",
    forgot: "Forgot my password or never set one",
    passwordSaved: "Password saved. Sign in with your email and the new password from now on.",
    resetSent: (email) =>
      `We sent a link to ${email ?? "your email"}. Open it — settings will open and you can set a new password without the current one.`,
    documents: "Documents",
    offer: "Terms of service",
    privacy: "Privacy policy",
  },

  validation: {
    emailTypo: "Looks like there's a typo in the email",
    emailSame: "This is your current email",
    currentRequired: "Enter your current password",
    passwordMin: (n) => `At least ${n} characters`,
    passwordSame: "The new password is the same as the current one",
    passwordMismatch: "Passwords don't match",
  },

  auth: {
    invalidLogin: "Wrong email or password",
    notConfirmed: "Confirm your email — the link is in your inbox",
    alreadyRegistered: "An account with this email already exists — sign in",
    rateLimit: "Too many attempts, try again in a minute",
    weak: "This password is too simple, choose another",
    emailTaken: "This email is already used by another account",
    samePassword: "The new password must differ from the old one",
    reauth: "To change the password, sign in again and retry",
    generic: "Something went wrong, please try again",
    confirmEmail: "Almost there: open the email, confirm your address, then sign in.",
    sessionExpired: "Your session has expired, sign in again",
    wrongCurrent:
      "The current password is wrong. If you never had one or forgot it, reset it by email.",
  },

  ownerTest: {
    label: "Test · visible to the owner only",
    reset: "Test mode",
    resetTitle: "Reset the cabinet?",
    resetText:
      "All batches, clips and finished reels, the niche and the code word will be deleted, and the subscription will be turned off. The cabinet will start from onboarding. This can't be undone.",
    resetConfirm: "Reset",
    cancel: "Cancel",
    processingTitle: "Rendering in progress",
    processingText: (n: number) =>
      `Batches being rendered: ${n}. If you reset now, the worker won't be able to finish them, and the next reset will remove its files.`,
    forceConfirm: "Reset anyway",
    subOn: "Activate subscription",
    subOff: "Turn off subscription",
    failed: "Something went wrong, please try again.",
    forbidden: "Access denied.",
  },

  serverError: (message) => {
    const known = SERVER_ERRORS[message];
    if (known) return known;
    const overflow = parseDemoOverflowMessage(message);
    if (overflow !== null) {
      return overflow === 1
        ? "The demo has room for 1 more clip."
        : `The demo has room for ${overflow} more clips.`;
    }
    return /[А-Яа-яЁё]/.test(message) ? "Something went wrong, please try again." : message;
  },
};
