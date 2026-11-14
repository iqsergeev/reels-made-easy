/** Cabinet texts in English. Typed as CabinetDict: a missing or extra key fails tsc. */
import type { CabinetDict } from "./ru";

const plural = (n: number, one: string, many: string) => (Math.abs(n) === 1 ? one : many);
const reelWord = (n: number) => plural(n, "reel", "reels");
const backingWord = (n: number) => plural(n, "clip", "clips");

/** Server functions answer in Russian. Known messages are shown in English. */
const SERVER_ERRORS: Record<string, string> = {
  "Публикация доступна по подписке.": "Publishing is available with a subscription.",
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
  "Демо закончилось: бесплатная партия уже собрана. Оформи подписку, чтобы собрать следующую.":
    "Your demo is over: the free batch has already been made. Subscribe to make the next one.",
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
    stillInWork: (n) => `Still in progress: ${n}. Reels will appear here when the batch is done.`,
    look: "View",
    emptyQueueTitle: "Queue is empty",
    emptyQueueText: "Nothing is being made right now. Upload videos and we'll make a new batch.",
    uploadVideo: "Upload videos",
    subscribeEyebrow: "Subscription",
    subscribeTitle: (price) => `Full access for ${price} a month`,
    subscribeLead:
      "Full batches without a watermark, hooks for your niche and unlimited clip uploads. Connecting an account for autoposting is billed separately. Access opens automatically after payment.",
  },

  nav: {
    sections: "Dashboard sections",
    reels: "Reels",
    calendar: "Calendar",
    inWorkTitle: "In progress",
    loading: "Loading…",
    queueEmpty: "Queue is empty.",
    readyCount: (n) => ` Ready: ${n} ${plural(n, "batch", "batches")}.`,
    uploadToStart: " Upload videos to make a batch.",
    batchesInWork: (n) => `${plural(n, "batch", "batches")} in progress`,
    queued: (n) => `Queued: ${n}`,
    processing: (n) => `Editing: ${n}`,
    ready: (n) => `Ready: ${n}`,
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
    eyebrow: "We'll ask once",
    title: "What's your account about?",
    lead: "Without this, hooks come out generic. With it, they're about your business and your clients. After that everything runs on its own.",
    pickNiche: "Or pick a niche",
    hookSound: "Here's how a hook will sound",
    pickForSample: "Pick a niche to see an example",
    product: "What you sell",
    audience: "Who it's for",
    codeWord: "Code word for comments — it goes into every hook",
    codeWordPlaceholder: "GUIDE",
    tone: "Tone of address",
    toneTy: "Casual",
    toneVy: "Formal",
    finish: "Done, let's go",
    changeLater: "You can change this any time in the «Reels» tab",
  },

  scan: {
    aria: "Profile analysis",
    title: "Fill it in from screenshots",
    text: (max) =>
      `Drop screenshots of your profile, post grid or insights — up to ${max}. We'll read the bio, post topics and reach and fill everything in. No need to connect Instagram.`,
    shotAlt: (i) => `Screenshot ${i}`,
    removeShot: (i) => `Remove screenshot ${i}`,
    addMore: "Add more",
    pick: "Choose screenshots",
    reading: "Reading…",
    run: "Analyze",
    seen: "What we noticed",
    filled: "The fields below are filled from these notes — fix anything that's off.",
    errNone: "Add at least one screenshot",
    errTooMany: (max) => `No more than ${max} screenshots at a time`,
    errNotImage: "Images only: a screenshot of your profile or insights",
    errTooBig: "File is too large, up to 10 MB",
    errSend: "Couldn't send the screenshots. Please try again.",
  },

  niche: {
    aria: "Niche",
    title: "Niche",
    none: "Not selected",
    codeWord: (w) => `Code word: ${w}`,
    saved: "Saved. The next reels will be made for this niche.",
    reconfigure: "Change niche",
    product: "What you sell",
    productPlaceholder: "For example: nutrition coaching",
    codeWordLabel: "Code word for comments",
    codeWordPlaceholder: "REELS",
    save: "Save",
    cancel: "Cancel",
  },

  upload: {
    steps: [
      { n: "01", title: "Sorting", note: "We'll group clips by scene and drop the bad ones" },
      { n: "02", title: "Niche hooks", note: "Written with the mechanics of viral reels" },
      { n: "03", title: "Editing", note: "As many reels as your posting period needs" },
    ],
    demoTitle: "Your first three clips",
    demoLead:
      "Upload your first three background clips and we'll write hooks for them. Any vertical videos from your gallery work: a walk, a café, the road, work.",
    title: "New Reels",
    lead: "Drop your videos and we'll do the rest: sort them, write hooks for your niche and edit a batch of reels for the next two weeks.",
    dropTitleDemo: "Choose 3 videos from your gallery",
    dropTitle: "Drag videos from your gallery here",
    dropDemoAdded: (n, of) => `Added ${n} of ${of}. No filming needed.`,
    dropMobile: (n) => `On a phone — up to ${n} videos at a time; you can pick several times.`,
    dropDesktop: "Walks, cafés, the road, work. You can pick a whole folder at once.",
    pickFiles: "Choose files",
    pickFolder: "Upload a folder",
    folderSummary: "Lots of videos? Prepare them on a computer and upload a folder",
    folderSteps: [
      [
        "iPhone → Mac:",
        "connect the phone with a cable, open Photos → Import and select the videos. Or in Photos on the iPhone select the clips → Share → AirDrop to your Mac.",
      ],
      [
        "iPhone → Windows:",
        "connect with a cable, tap Trust on the phone, open File Explorer → Apple iPhone → DCIM and copy the videos to a separate folder.",
      ],
      [
        "Android:",
        "connect with a cable, choose File transfer on the phone, open the phone storage → DCIM/Camera and copy the videos. On a Mac use Android File Transfer.",
      ],
      [
        "",
        "Put the clips in one folder, open the dashboard on a computer and click «Upload a folder».",
      ],
    ],
    folderNote: (n) =>
      `We only take videos (MP4, MOV) from the folder and skip photos. Up to ${n} videos per batch; uploads resume where they stopped.`,
    errFolderEmpty: "There are no videos in this folder. Choose a folder with MP4 or MOV files.",
    errNotVideo: "Choose video files: MP4, MOV or another supported format.",
    errTooLarge: "Each file can be up to 500 MB.",
    errSession: "Your session has expired. Sign in again and retry the upload.",
    errCreate: "Couldn't create the batch. Check your connection and try again.",
    uploadedOf: (done, total) => `Uploaded ${done} of ${total}`,
    bytesOf: (loaded, total) => `${loaded} of ${total} MB`,
    errorsCount: (n) => ` · errors: ${n}`,
    addMore: "Add more",
    overall: (p) => `Overall progress: ${p}%`,
    retry: "Retry",
    remove: (name) => `Remove ${name}`,
    fileProgress: (name) => `Upload progress for ${name}`,
    fileUploaded: (mb) => `Uploaded · ${mb} MB`,
    fileError: "Error",
    fileQueued: (mb) => `Queued · ${mb} MB`,
    notAllUploaded: "Some videos didn't upload. Click «Retry» on the failed files or remove them.",
    creating: "Creating the batch…",
    uploading: (done, total) => `Uploading ${done}/${total}…`,
    makeHooks: "Write hooks",
    needMore: (n) => `${n} more needed`,
    build: "Make the batch",
    limitDemo: (n) => `The demo needs exactly ${n} clips. Extra videos weren't added.`,
    limitBatch: (n) => `A batch fits up to ${n} videos. Add the rest to the next one.`,
    limitMobile: (max, took) =>
      `On a phone you can pick up to ${max} videos at a time. We added the first ${took}; pick the rest again or upload a folder from a computer.`,
    limitPick: (max, took) =>
      `You can pick up to ${max} videos at a time. We added the first ${took}.`,
  },

  hooks: {
    eyebrow: "Step 2 of 3 · hooks",
    title: "Hooks for your clips",
    lead: "This is the text on the first frame. Every hook has the code word: viewers type it in the comments. Edit the text if you like, then start editing.",
    codeWord: "Code word",
    regenerateAll: "Regenerate all",
    templates: "Generation is unavailable right now — we used proven templates for your niche.",
    writing: "Writing a hook…",
    clipLabel: (i, name) => `Clip ${i} · ${name}`,
    noCodeWord: "No code word — we'll add it when starting.",
    another: "Another option",
    confirm: (n) => `Looks good, make ${n} ${reelWord(n)}`,
    replace: "Replace clips",
    errGenerate: "Couldn't write hooks. Please try again.",
    errStart: "Couldn't start editing. Check your connection and try again.",
  },

  queue: {
    building: "Making your reels",
    queued: "Batch is queued",
    lead: "The status updates by itself. As soon as the batch is ready, the reels will appear here — you can close the tab and come back later.",
    batchFrom: (time, n) => `Batch from ${time} · ${n} ${backingWord(n)}`,
    montage: "Editing",
    inQueue: (pos) => `Queued${pos > 1 ? ` · #${pos}` : ""}`,
    buildingNote: (n) => `Making ${n} ${reelWord(n)}: adding hooks and editing.`,
    waitingNote: "Waiting for the editor to pick up the batch. Usually under a minute.",
    safe: "Your source videos won't be lost if you reload: they're stored in secure storage.",
    refresh: "Refresh",
    uploadMore: "Upload more videos",
  },

  magic: {
    title: "Making your batch",
    lead: "You can close the tab — we'll notify you when the batch is ready.",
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
    status: {
      published: "Published",
      scheduled: "Scheduled",
      failed: "Not published",
    },
    eyebrowDemo: "Demo batch",
    eyebrow: "Batch ready",
    title: (n) => `${n} ${reelWord(n)} ready`,
    leadDemo: (n, total) =>
      `This is a demo: ${n} of ${total} with a watermark. The full batch without a watermark and publishing come with a subscription.`,
    lead: (niche) =>
      `Niche: “${niche}”. Download the reels or publish them to the connected account.`,
    scheduleFor: "Schedule for:",
    publishAll: "Publish all on schedule",
    next: "Make the next batch",
    failedSome: (n) => `Couldn't send ${n} ${reelWord(n)}. Please try again.`,
    sentNow: "Sent for publishing.",
    scheduled: (period) => `Scheduled over ${period}.`,
    errSend: "Couldn't send. Please try again.",
    demoLock: "You can download the reels now. Publishing via the calendar opens after payment.",
    noOutputs: "The batch is done, but the reels didn't load. Click «Refresh» or reload the page.",
    noPreview: "Preview didn't load. Reload the page.",
    watermark: "Clever Reels · demo",
    done: "Ready",
    download: "Download",
    publish: "Publish",
    publishCalendar: "Publish via calendar",
    afterPayment: "Opens after you subscribe",
  },

  memes: {
    cardText: "Your shot, a line on top and a sharp cut to a meme — people watch these to the end.",
    cardButton: "Make a meme reel",
    back: "Back to Reels",
    eyebrow: "A format that takes off",
    title: "Memes",
    lead: "A shot of you just looking at the camera, a line on top — and a sharp cut to a meme. The cut breaks expectations, so people watch these to the end.",
    steps: [
      { n: "01", t: "Your shot", d: "Look at the camera and say nothing. That's all." },
      { n: "02", t: "A line on top", d: "One line the viewer recognizes themselves in." },
      { n: "03", t: "Cut to a meme", d: "A sharp cut is what keeps people watching." },
    ],
    shotTitle: "A shot of you looking at the camera",
    shot: (i) => `shot ${i}`,
    lineTitle: "Line on the first frame",
    lineFor: (niche) => `picked for the “${niche}” niche`,
    lines: [
      "When a client asks “any discount?”",
      "When you promised to post a reel every day",
      "When you open the editor at 11 pm",
      "When you filmed a story and the sound didn't record",
    ],
    ownLine: "Or write your own",
    clipTitle: "Meme for the second shot",
    clipNote:
      "These are our own clips — you can post them freely. We don't hand out memes cut from movies or other people's videos: the account owner gets the claims for those.",
    clips: {
      door: { title: "Door slam", mood: "sharp ending" },
      sigh: { title: "Heavy sigh", mood: "“here we go again”" },
      spill: { title: "Spilled coffee", mood: "it all went wrong" },
      fridge: { title: "Fridge search", mood: "emptiness" },
      phone: { title: "Phone scrolling", mood: "procrastination" },
      joy: { title: "Sudden joy", mood: "it worked" },
    },
    uploadOwn: "Upload your own meme",
    build: (n) => `Make ${n} ${reelWord(n)}`,
    demoNote: "The demo makes one reel with a watermark.",
  },

  autopost: {
    title: "Autoposting",
    lead: "Connect Instagram once and batches will go out on schedule by themselves. As trial Reels: they're shown to people who don't follow you yet, so you can test hooks without risking your followers' feed.",
    features: [
      { title: "Posts on schedule", note: "We'll pick times for your audience" },
      { title: "Winning hook", note: "The next batch is built around it" },
      { title: "Code word replies", note: "Comment “REELS” — get a DM" },
      { title: "Multiple accounts", note: "Each with its own niche and hooks" },
    ],
    price: "590 ₽",
    perMonth: "/ mo per account",
    requirement: "Requires a professional Instagram account (Creator or Business)",
    connect: "Connect Instagram",
  },

  calendar: {
    title: "Calendar",
    sub: "@your.account · 3 trial Reels a day · times picked automatically",
    autopilot: "autopilot on",
    weekDays: ["MON 11", "TUE 12", "WED 13", "THU 14", "FRI 15", "SAT 16", "SUN 17"],
    demoHooks: [
      "I don't film reels every day anymore",
      "A batch of reels in two minutes. No editor",
      "I didn't edit this reel",
      "Editing for $0 and 0 tokens",
      "One shot = 5 different reels",
    ],
    statsTitle: "Watch-through by hook",
    statsNote: "Example view — data appears after 24 hours",
    statHooks: [
      "I don't film anymore…",
      "A batch of reels in two minutes",
      "I didn't edit this reel",
      "Editing for $0",
      "One shot = 5 reels",
    ],
    winner: "took off",
    nextTitle: "Next batch",
    nextText:
      "It'll be made automatically on November 18 around the hook “A batch of reels in two minutes” — it keeps viewers best.",
    buildNow: "Make it now",
    disconnect: "Disconnect (prototype demo)",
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
    ],
    addonTitle: "Connecting an account for autoposting",
    addonNote: "A separate add-on, not included in the subscription. Connect Instagram and batches go out on schedule by themselves.",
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
    lead: (n, price) =>
      `Your free batch (${n} ${reelWord(n)} with a watermark) is done. Subscribe for ${price} a month and upload new clips right away. Access opens automatically after payment.`,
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

  settings: {
    title: "Settings",
    lead: "Language, sign-in email, password and documents. You can change your niche in the «Reels» tab.",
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
    const demo = /^В демо собираем ровно (\d+) подложки\.$/.exec(message);
    if (demo) return `The demo uses exactly ${demo[1]} clips.`;
    return /[А-Яа-яЁё]/.test(message) ? "Something went wrong, please try again." : message;
  },
};
