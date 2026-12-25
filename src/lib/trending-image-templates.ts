import type { PromptTemplate } from "./prompt-templates";

export type ImageTemplateCategory =
  | "fashion"
  | "editorial"
  | "viral"
  | "surreal"
  | "poster";

export const IMAGE_TEMPLATE_CATEGORIES: readonly {
  id: ImageTemplateCategory;
  label: { ru: string; en: string };
}[] = [
  { id: "fashion", label: { ru: "Фешн и портрет", en: "Fashion & portrait" } },
  { id: "editorial", label: { ru: "Люкс и эдиториал", en: "Luxury & editorial" } },
  { id: "viral", label: { ru: "Вирусные и Y2K", en: "Viral & Y2K" } },
  { id: "surreal", label: { ru: "Сюрреализм и кино", en: "Surreal & cinema" } },
  { id: "poster", label: { ru: "Постеры и продукт", en: "Posters & product" } },
];

export type ImageStylePreset = {
  id: string;
  label: { ru: string; en: string };
  desc: { ru: string; en: string };
  modifier: { ru: string; en: string };
};

export type ImageMoodboardPreset = {
  id: string;
  label: { ru: string; en: string };
  modifier: { ru: string; en: string };
};

/** 13 стилевых пресетов для быстрой стилизации фото-генерации. */
export const IMAGE_STYLE_PRESETS: readonly ImageStylePreset[] = [
  {
    "id": "y2k-posters",
    "label": {
      "ru": "Y2K Постеры",
      "en": "Y2K Posters"
    },
    "desc": {
      "ru": "Яркая эстетика 2000-х и постерная графика",
      "en": "Vibrant 2000s poster graphic aesthetic"
    },
    "modifier": {
      "ru": "в яркой эстетике Y2K-постера 2000-х, глянцевый контраст, постерная графика",
      "en": "Y2K 2000s poster aesthetic, glossy contrast, graphic layout"
    }
  },
  {
    "id": "flash-2000s",
    "label": {
      "ru": "Вспышка 2000-х",
      "en": "2000s Flash"
    },
    "desc": {
      "ru": "Мыльница с прямой вспышкой, стиль 2000-х",
      "en": "Direct compact-camera flash, 2000s fashion"
    },
    "modifier": {
      "ru": "снято на цифровую мыльницу 2000-х с прямой жёсткой вспышкой, живые тени",
      "en": "2000s compact digicam direct hard flash photography"
    }
  },
  {
    "id": "candid-phone",
    "label": {
      "ru": "Живой кадр",
      "en": "Candid Camera"
    },
    "desc": {
      "ru": "Естественный неидеальный кадр на камеру",
      "en": "Natural candid smartphone camera look"
    },
    "modifier": {
      "ru": "естественный живой кадр на камеру, без студийной постановки, натуральный свет",
      "en": "candid natural digital camera shot, authentic unposed lighting"
    }
  },
  {
    "id": "afterparty-flash",
    "label": {
      "ru": "Ночная вечеринка",
      "en": "Afterparty Cam"
    },
    "desc": {
      "ru": "Контрастная ночная вспышка, атмосфера вечеринки",
      "en": "High-contrast night flash afterparty vibe"
    },
    "modifier": {
      "ru": "контрастная ночная вспышка в духе закрытой вечеринки, лёгкое движение и зерно",
      "en": "high-contrast night flash afterparty editorial, subtle grain"
    }
  },
  {
    "id": "quiet-luxury",
    "label": {
      "ru": "Тихая роскошь",
      "en": "Quiet Luxury"
    },
    "desc": {
      "ru": "Глянцевый люксовый фешн-эдиториал 90-х",
      "en": "90s glossy luxury fashion editorial"
    },
    "modifier": {
      "ru": "эстетика тихой роскоши, глянцевый фешн-эдиториал 90-х, благородные оттенки",
      "en": "quiet luxury 90s high-fashion editorial, refined muted tones"
    }
  },
  {
    "id": "giant-surreal",
    "label": {
      "ru": "Гигантский объект",
      "en": "Giant Scale"
    },
    "desc": {
      "ru": "Сюрреалистичный тренд с гигантскими предметами",
      "en": "Surreal giant accessory or giant scale trend"
    },
    "modifier": {
      "ru": "сюрреалистичный масштаб с гигантским объектом в реальной среде, фотореализм",
      "en": "surreal giant-scale object integrated seamlessly into a real scene"
    }
  },
  {
    "id": "amalfi-sunset",
    "label": {
      "ru": "Летний Амальфи",
      "en": "Amalfi Summer"
    },
    "desc": {
      "ru": "Сочная летняя эстетика и золотой закат",
      "en": "Sun-drenched summer & golden sunset"
    },
    "modifier": {
      "ru": "сочная летняя эстетика побережья, золотой закатный свет, тёплые плёночные тона",
      "en": "Amalfi summer golden hour sunlight, warm film palette"
    }
  },
  {
    "id": "tokyo-neon",
    "label": {
      "ru": "Неоновый Токио",
      "en": "Tokyo Street"
    },
    "desc": {
      "ru": "Неоновый Токио и уличный стиль",
      "en": "Neon Tokyo & urban street style"
    },
    "modifier": {
      "ru": "ночной неоновый уличный стиль, мокрый асфальт, отражения вывесок и киношный контраст",
      "en": "neon Tokyo street style, wet asphalt reflections, cinematic night"
    }
  },
  {
    "id": "cinema-noir",
    "label": {
      "ru": "Кино и нуар",
      "en": "Cinema Noir"
    },
    "desc": {
      "ru": "Кинокадр, киберпанк и нуарный свет",
      "en": "Cinematic frame, cyberpunk & hallway noir"
    },
    "modifier": {
      "ru": "киношный кадр в духе нуара и футуризма, глубокие тени, контровой свет",
      "en": "cinematic noir futuristic lighting, deep shadows, rim light"
    }
  },
  {
    "id": "pastel-glam",
    "label": {
      "ru": "Пастельный гламур",
      "en": "Pastel Glam"
    },
    "desc": {
      "ru": "Гламур, пастель и воздушный поп-стиль",
      "en": "Glamorous pastel & soft pop aesthetic"
    },
    "modifier": {
      "ru": "воздушная пастельная палитра, мягкий розовый свет, глянцевый поп-гламур",
      "en": "soft pastel pop-glam aesthetic, dreamy pink highlights"
    }
  },
  {
    "id": "street-glitch",
    "label": {
      "ru": "Стрит и глитч",
      "en": "Street & Glitch"
    },
    "desc": {
      "ru": "Уличная, альт и глитч-эстетика",
      "en": "Graffiti, grunge & glitch street aesthetic"
    },
    "modifier": {
      "ru": "уличная альт-эстетика, лёгкий гранж, графичные фактуры и смелый контраст",
      "en": "urban grunge & subtle glitch editorial texture, bold contrast"
    }
  },
  {
    "id": "photo-booth",
    "label": {
      "ru": "Фотобудка и 0.5",
      "en": "0.5 & Photo Booth"
    },
    "desc": {
      "ru": "Трендовые селфи-форматы и винтажная фотобудка",
      "en": "0.5 wide selfie & vintage photo booth"
    },
    "modifier": {
      "ru": "широкоугольный кадр 0.5 или винтажная фотобудка, живые эмоции и прямой свет",
      "en": "0.5 wide-angle selfie or vintage photo booth lighting, candid mood"
    }
  },
  {
    "id": "japandi-glow",
    "label": {
      "ru": "Джапанди и глянец",
      "en": "Japandi & Glow"
    },
    "desc": {
      "ru": "Минимализм, аутдор-фешн и глянцевый бьюти-лук",
      "en": "Minimalist Japandi, outdoor fashion & glossy beauty"
    },
    "modifier": {
      "ru": "чистый минимализм джапанди, мягкий рассеянный свет, гладкие натуральные фактуры",
      "en": "minimalist Japandi aesthetic, soft diffused daylight, glossy skin finish"
    }
  }
];

/** 7 световых мудбордов для атмосферы и цветокоррекции. */
export const IMAGE_MOODBOARDS: readonly ImageMoodboardPreset[] = [
  {
    "id": "theatrical-light",
    "label": {
      "ru": "Театральный свет",
      "en": "Theatrical light"
    },
    "modifier": {
      "ru": "театральный направленный свет софитов, драматичные глубокие тени",
      "en": "theatrical spotlight lighting, dramatic deep shadows"
    }
  },
  {
    "id": "general-editorial",
    "label": {
      "ru": "Универсальный глянец",
      "en": "Editorial balance"
    },
    "modifier": {
      "ru": "сбалансированный журнальный свет и чистый цвет",
      "en": "balanced editorial lighting and crisp color"
    }
  },
  {
    "id": "candy-pink",
    "label": {
      "ru": "Конфетно-розовый",
      "en": "Candy pink glow"
    },
    "modifier": {
      "ru": "нежное конфетно-розовое свечение и атмосферная дымка",
      "en": "candy-pink underwater glow and soft atmospheric haze"
    }
  },
  {
    "id": "double-exposure",
    "label": {
      "ru": "Двойная экспозиция",
      "en": "Double exposure"
    },
    "modifier": {
      "ru": "художественная двойная экспозиция, плавное наложение силуэтов",
      "en": "artistic double exposure, layered silhouettes"
    }
  },
  {
    "id": "extraterrestrial",
    "label": {
      "ru": "Внеземной",
      "en": "Extraterrestrial"
    },
    "modifier": {
      "ru": "внеземная футуристичная атмосфера, холодные неземные блики",
      "en": "extraterrestrial surreal atmosphere, otherworldly light"
    }
  },
  {
    "id": "asian-nostalgia",
    "label": {
      "ru": "Азиатская ностальгия",
      "en": "Asian nostalgia"
    },
    "modifier": {
      "ru": "тёплая плёночная азиатская ностальгия, мягкий нефритовый и янтарный свет",
      "en": "warm film Asian nostalgia, soft jade and amber tones"
    }
  },
  {
    "id": "icy-minimal",
    "label": {
      "ru": "Холодный минимализм",
      "en": "Icy minimal"
    },
    "modifier": {
      "ru": "холодная ледяная палитра, кристальная резкость и минимализм",
      "en": "icy cool palette, crystalline sharpness and minimal styling"
    }
  }
];

/** 19 трендовых фотошаблонов с автоподстановкой модели и референс-слота. */
export const TRENDING_IMAGE_TEMPLATES: PromptTemplate[] = [
  {
    "id": "chrome-helmet-portrait",
    "icon": "user",
    "tone": "mid",
    "aspect": "3:4",
    "imageUrl": "/templates/image/17-chrome-helmet-portrait.webp",
    "model": "nano-banana-2",
    "imageCategory": "fashion",
    "inputSlots": [
      "refs"
    ],
    "inputHint": {
      "ru": "Загрузи портрет героя, чтобы адаптировать позу и черты",
      "en": "Upload a hero portrait to adapt framing and features"
    },
    "title": {
      "ru": "Хром-портрет на ретро-плёнку",
      "en": "Chrome helmet retro film portrait"
    },
    "lead": {
      "ru": "Скульптурный чёрный хром, аналоговое зерно 70-х",
      "en": "Sculptural black chrome helmet, 1970s film grain"
    },
    "prompt": {
      "ru": "Крупный фэшн-портрет: человек в глянцевом чёрно-хромовом скульптурном шлеме с тонкой прорезью для глаз и двумя острыми гранями по бокам, видны глянцевые алые губы, ровный серо-оливковый студийный фон, жёсткий блик софтбокса, эстетика аналоговой плёнки 1970-х с мягким зерном",
      "en": "Close-up fashion portrait of a person wearing a sculptural glossy black-chrome helmet that covers the whole face. The helmet has a vertical split seam, a thin cross-shaped eye slit, and two sharp horn-like spikes at the sides. Only glossy red lips show through a narrow opening. The neck and shoulders are bare with oiled skin. The background is a flat pale sage-grey studio wall. A single hard softbox reflection sits on the forehead. Retro 1970s analog film look, soft grain, slightly faded colors, centered composition, shot at eye level."
    }
  },
  {
    "id": "crimson-cobalt-beauty",
    "icon": "user",
    "tone": "dark",
    "aspect": "3:4",
    "imageUrl": "/templates/image/18-crimson-cobalt-beauty.webp",
    "model": "nano-banana-2",
    "imageCategory": "fashion",
    "inputSlots": [
      "refs"
    ],
    "inputHint": {
      "ru": "Загрузи фото героя для переноса внешности в бьюти-образ",
      "en": "Upload a portrait to transfer likeness into the beauty shot"
    },
    "title": {
      "ru": "Бьюти-портрет: алый на кобальте",
      "en": "Crimson on cobalt beauty portrait"
    },
    "lead": {
      "ru": "Сюрреалистичный цветовой блок и студийный глянец",
      "en": "Surreal color-block beauty editorial"
    },
    "prompt": {
      "ru": "Сюрреалистичный крупный бьюти-портрет на насыщенном кобальтово-синем фоне: выразительный контраст алого акцента и синей палитры, чистая глянцевая текстура кожи, драматичный студийный свет, журнальная макро-съёмка",
      "en": "Shot on a Sinar 4x5 large-format view camera with a Schneider Symmar 150mm lens at f/22, extreme close-up of the face, cropped tight and slightly off-centre. A cold, doll-like and surreal beauty, as a female model, with lacquered red lips, glossy nails, porcelain skin and immaculately set hair, wears a pearl-embroidered high collar, eyes closed, lips glossy red, head tilted back, against a saturated blue backdrop. Hard frontal flash with high contrast and no fill, graded in saturated red and blue. Kodak Ektachrome 4x5 sheet film with saturated, glossy colour; pearls adhered to the skin, glossy lips, lacquered lashes, sharp 4x5 detail, captured as a real photograph rather than CGI or illustration, with true optical depth of field, physically correct light falloff, skin showing pores, fine vellus hair and natural asymmetry, and garments with real weight, seams and creases, no natural daylight realism, no muted colour, no casual snapshot, no centred conventional composition."
    }
  },
  {
    "id": "pop-art-color-block",
    "icon": "layout",
    "tone": "light",
    "aspect": "1:1",
    "imageUrl": "/templates/image/19-pop-art-color-block.webp",
    "model": "gpt-image-2",
    "imageCategory": "poster",
    "title": {
      "ru": "Поп-арт постер с цветовыми блоками",
      "en": "Pop-art color-block poster"
    },
    "lead": {
      "ru": "Плоская постерная графика и контрастная типографика",
      "en": "Bold flat color-block poster graphic"
    },
    "prompt": {
      "ru": "Смелый поп-арт постер в квадратном формате: плоские контрастные цветовые блоки, выразительный силуэт в центре, сочная полиграфическая фактура, стиль современного выставочного плаката",
      "en": "Graphic art-direction poster portrait, vertical 4:5. High-end studio photograph with a sculptural finish, realistic adult model, natural skin texture, crisp edges, hard directional key light, deep shadows, fine film grain. Head and shoulders, head filling the middle 55% of frame, clean space above and below. Flat saturated colour blocks, no gradients. No text, letters, logos or watermark. Black woman, shaved head, profile left. Ultramarine with a tomato red square. Sculpted chrome ear cuff, black funnel neck"
    }
  },
  {
    "id": "y2k-flash-snowglobe",
    "icon": "image",
    "tone": "dark",
    "aspect": "1:1",
    "imageUrl": "/templates/image/20-y2k-flash-snowglobe.webp",
    "model": "nano-banana-2",
    "imageCategory": "viral",
    "inputSlots": [
      "refs"
    ],
    "inputHint": {
      "ru": "Загрузи фото героя или объекта для обложки в стиле 2000-х",
      "en": "Upload a hero or subject photo for the 2000s cover"
    },
    "title": {
      "ru": "Обложка 2005 года со вспышкой",
      "en": "2005 flash cover in snowglobe"
    },
    "lead": {
      "ru": "Прямая вспышка цифровой мыльницы и эстетика Y2K",
      "en": "Direct 2000s digicam flash Y2K aesthetic"
    },
    "prompt": {
      "ru": "Вирусная обложка в стиле 2005 года: прямая жёсткая вспышка цифровой мыльницы, эффект стеклянного снежного шара, блеск и лёгкая неидеальность кадра, яркая Y2K-эстетика с живыми бликами",
      "en": "Holiday album cover photo of a fictional emo pop-punk band, 2005. Four adults in their late 20s stand crammed inside a giant inflatable snow globe on a suburban front lawn at night, posing dead serious while fake snow swirls around them. On the left, a tall man with jet-black side-swept bangs and smudged eyeliner wears a tight black blazer and a loose red tie. Next to him, a woman with choppy platinum and black hair wears a striped long-sleeve shirt under a black band tee and holds a cherry red electric guitar wrapped in silver tinsel. Next to her, a stocky man with spiky frosted tips wears a black hoodie and a white studded belt, his arms crossed. On the right, a skinny man with shaggy brown hair and a lip ring presses one palm flat against the clear plastic. The globe glows from inside on a puffy red inflatable base. Behind it, a modest house is overloaded with tangled multicolored Christmas lights, and an old minivan sits in the driveway. Harsh direct flash, early 2000s compact digital camera, slight low angle, deep black sky, cold blue snow against warm lights, oversaturated color, fine grain. Square composition, entire globe in frame, empty night sky at the top. No text."
    }
  },
  {
    "id": "theatrical-food-shot",
    "icon": "box",
    "tone": "dark",
    "aspect": "3:4",
    "imageUrl": "/templates/image/21-theatrical-food-shot.webp",
    "model": "nano-banana-2",
    "imageCategory": "poster",
    "inputSlots": [
      "refs"
    ],
    "inputHint": {
      "ru": "Загрузи фото блюда или продукта для предметной съёмки",
      "en": "Upload a food or product photo for studio styling"
    },
    "title": {
      "ru": "Фуд-кадр в театральном свете",
      "en": "Theatrical spotlight food shot"
    },
    "lead": {
      "ru": "Сочная предметка с направленным лучом света",
      "en": "Dramatic spotlight culinary editorial"
    },
    "prompt": {
      "ru": "Сочный гастрономический кадр в театральном свете: направленный тёплый луч выхватывает аппетитную текстуру блюда на тёмном бархатном фоне, выразительные тени, глубокий контраст, рекламная фуд-съёмка премиум-класса",
      "en": "Red shaved ice with thin, long strands, served in a black plastic bowl. The ice is not creamy but icy and granular. Fresh strawberries are placed around the bowl, not inside it. No other toppings or plates."
    }
  },
  {
    "id": "iceland-luxury-editorial",
    "icon": "user",
    "tone": "mid",
    "aspect": "3:4",
    "imageUrl": "/templates/image/22-iceland-luxury-editorial.webp",
    "model": "nano-banana-2",
    "imageCategory": "editorial",
    "inputSlots": [
      "refs"
    ],
    "inputHint": {
      "ru": "Загрузи фото героя - перенесём его в исландский эдиториал",
      "en": "Upload a hero photo to place them into the Iceland editorial"
    },
    "title": {
      "ru": "Люкс-эдиториал в Исландии",
      "en": "Iceland luxury fashion editorial"
    },
    "lead": {
      "ru": "Чёрный вулканический пейзаж и высокая мода",
      "en": "Volcanic Icelandic landscape high-fashion shoot"
    },
    "prompt": {
      "ru": "Люксовый глянцевый эдиториал в Исландии: герой в архитектурном пальто среди чёрных вулканических скал и ледяного тумана, мягкий рассеянный северный свет, холодная благородная палитра, съёмка на среднеформатную камеру",
      "en": "HIGH-FASHION WINTER COUTURE EDITORIAL, photographed in the remote Icelandic wilderness. Use the exact same female model from the character reference. Preserve her facial identity, facial proportions, eye colour, dark hair and natural skin texture. WARDROBE: An enormous sculptural ivory faux-fur couture coat with exaggerated rounded shoulders, an architectural oversized silhouette and an exceptionally high fur collar partially framing her face. The coat is worn over a minimal fitted ivory bodysuit, sheer white tights and pointed ivory leather boots. The fur should look exceptionally luxurious, dense, tactile and realistic, with individual strands visible. POSE: Full-body fashion photograph. The model stands in untouched snow with her body slightly turned sideways, one shoulder dramatically raised, one hand disappearing inside the oversized coat and the other gently touching the collar. Her chin is lifted slightly. She looks directly into the camera with a distant, cold, almost aristocratic expression. Her posture is elongated and unconventional, with a slight asymmetry in her stance. LOCATION: Icelandic glacier wilderness, enormous snow-covered volcanic mountains in the background, endless white snowfields, subtle dark volcanic rock formations partially visible through the snow. No buildings, no tourists, no roads, no artificial structures. ART DIRECTION: Extremely sophisticated"
    }
  },
  {
    "id": "inverted-blue-hour-city",
    "icon": "film",
    "tone": "dark",
    "aspect": "3:4",
    "imageUrl": "/templates/image/23-inverted-blue-hour-city.webp",
    "model": "nano-banana-2",
    "imageCategory": "surreal",
    "title": {
      "ru": "Перевёрнутый город в синий час",
      "en": "Inverted blue-hour city"
    },
    "lead": {
      "ru": "Сюрреалистичная геометрия мегаполиса и тёплые огни",
      "en": "Surreal upside-down metropolis at blue hour"
    },
    "prompt": {
      "ru": "Сюрреалистичный кинокадр перевёрнутого города в синий час: глубокое кобальтовое небо контрастирует с тёплыми янтарными огнями окон и фонарей, зеркальная архитектура уходит вверх, атмосферная дымка и киношный объём",
      "en": "35mm film photograph at deep blue hour. A second city hangs upside down from the sky, its towers pointing down, thousands of orange windows glowing, filling the whole upper half of the frame. In the centre, a young man in a white t-shirt and dark trousers stands on a wide empty plaza, reaching up. Above him, a young woman in a white t-shirt and loose jeans stands upside down on the pavement of the inverted city, reaching down, her short dark hair falling toward him. Their fingertips just touch. Mist drifts between the two cities. Wide low-angle view, 28mm lens, underexposed, heavy film grain, soft focus, faded blue and orange colours, real photograph, immense scale."
    }
  },
  {
    "id": "amber-rooftop-portrait",
    "icon": "user",
    "tone": "dark",
    "aspect": "3:4",
    "imageUrl": "/templates/image/24-amber-rooftop-portrait.webp",
    "model": "nano-banana-2",
    "imageCategory": "fashion",
    "inputSlots": [
      "refs"
    ],
    "inputHint": {
      "ru": "Загрузи портрет героя для съёмки на вечерней крыше",
      "en": "Upload a hero portrait for the dusk rooftop shoot"
    },
    "title": {
      "ru": "Кинопортрет на крыше в сумерках",
      "en": "Amber dusk rooftop portrait"
    },
    "lead": {
      "ru": "Тёплый закатный свет и огни вечернего города",
      "en": "Warm amber dusk light over city skyline"
    },
    "prompt": {
      "ru": "Кинопортрет на крыше высотки в янтарных сумерках: тёплый контровой свет заката обрисовывает силуэт героя, на фоне мягкое боке вечернего мегаполиса, естественная фактура кожи, кадр на объектив 50мм",
      "en": "Dusk softly envelops a young man standing alone on an urban rooftop, the fading amber light casting warm highlights across his slim silhouette. His posture is thoughtful, fingers loosely clasped as a gentle breeze tousles dark, natural hair. The worn brick walls around him carry the silent tales of the city, their coarse texture illuminated by streaks of golden light slipping beneath rusted fire escapes. Muted blue and burnt sienna hues mingle in the cooling air, contrasting with the subtle sheen of his layered fabrics, each thread capturing the quiet resilience of twilight. Framing his figure in a medium shot, the depth blurs distant skyline and speckled streetlights, isolating this moment of introspective calm, all rendered in soft cinematic clarity with a gentle grain that whispers nostalgia and hope."
    }
  },
  {
    "id": "candy-pink-rain-cover",
    "icon": "image",
    "tone": "mid",
    "aspect": "16:9",
    "imageUrl": "/templates/image/25-candy-pink-rain-cover.webp",
    "model": "nano-banana-2",
    "imageCategory": "viral",
    "inputSlots": [
      "refs"
    ],
    "inputHint": {
      "ru": "Загрузи фото героя для обложки в стиле 2000-х",
      "en": "Upload a hero photo for the 2000s rain cover"
    },
    "title": {
      "ru": "Поп-обложка 2000-х в дождливых сумерках",
      "en": "2000s candy-pink rain cover"
    },
    "lead": {
      "ru": "Розовый неон, мокрый асфальт и глянец 2000-х",
      "en": "Candy-pink twilight rain 2000s pop aesthetic"
    },
    "prompt": {
      "ru": "Поп-обложка в эстетике 2000-х в дождливых сумерках: мягкий розово-конфетный свет отражается в каплях дождя и мокром асфальте, киношная широкоформатная композиция, лёгкая плёночная дымка",
      "en": "An early 2000s boy band heartbreak ballad album cover. Four handsome men in their late twenties with frosted hair tips, in matching black suits and open-collar black satin shirts, on a wet suburban front lawn at blue dusk in light rain. In the center stands a big inflatable lawn snowman made of shiny white nylon, slowly losing its air: its round bottom is still puffy, but its upper body has gone soft and wrinkled and has folded forward over the shoulder of the kneeling lead singer, like a tired hug. The snowman has a simple printed cartoon smile, two black dot eyes, an orange cone nose, a small black top hat and a red scarf. Visible nylon seams and creases, a little electric air blower and a cable on the grass beside it. The singer holds it tightly, eyes closed, heartbroken. The other three stand behind in a line, one with a hand on his heart, one looking up at the sky, one turning away. Houses with soft Christmas lights behind them. Backlit raindrops, glossy pop photography, soft film glow, completely serious, no lettering."
    }
  },
  {
    "id": "burgundy-gold-feast",
    "icon": "image",
    "tone": "dark",
    "aspect": "16:9",
    "imageUrl": "/templates/image/26-burgundy-gold-feast.webp",
    "model": "nano-banana-2",
    "imageCategory": "editorial",
    "inputSlots": [
      "refs"
    ],
    "inputHint": {
      "ru": "Загрузи фото героя для интеграции в вечерний эдиториал",
      "en": "Upload a hero photo to place into the luxury banquet"
    },
    "title": {
      "ru": "Театральный эдиториал «Праздничный хаос»",
      "en": "Burgundy & gold theatrical feast"
    },
    "lead": {
      "ru": "Бордовый бархат, золото, бокалы и живая динамика",
      "en": "Burgundy velvet, gold accents and banquet drama"
    },
    "prompt": {
      "ru": "Театральный люкс-эдиториал в палитре бордо и золота: роскошный банкетный стол, хрустальные бокалы, свечи, динамичный свет софитов, насыщенные глубокие тени, атмосфера светского вечера из глянца",
      "en": "A spectacular, highly photorealistic 16:9 luxury fashion magazine editorial photograph depicting an extravagant and hilariously disastrous Christmas Eve dinner preparation. A sophisticated theatrical fashion tableau combining glamorous couture, absurdist domestic comedy, nostalgic Christmas warmth and cinematic visual storytelling. EXACTLY FIVE DISTINCT HUMAN CHARACTERS INSIDE THE KITCHEN: one adult mother, one adult father, one elderly grandmother, one little boy and one little girl. Each character has a clearly different face, age, hairstyle, body shape and outfit. No duplicated characters or additional fashion models. THE MOTHER - CENTRAL EDITORIAL SUBJECT: An exceptionally glamorous woman in her early thirties stands beside the cooking range, looking directly into the camera with a magnificently unimpressed, slightly exhausted expression. Her naturally chestnut-brown hair is styled in a voluminous, slightly messy high bun with loose face-framing curls. Sophisticated burgundy lipstick, naturally flushed cheeks, subtle freckles and expressive eyes. Dress her in an extravagant dark burgundy silk satin evening gown with an asymmetrical sculptural neckline, fitted waist and elegant draping. A beautifully elaborate antique ivory floral lace apron is tied around her waist with an oversized burgundy velvet bow. Sculptural gold earrings, long burgundy manicured nails and elegant bla"
    }
  },
  {
    "id": "alpine-lake-white-yak",
    "icon": "image",
    "tone": "light",
    "aspect": "4:3",
    "imageUrl": "/templates/image/27-alpine-lake-white-yak.webp",
    "model": "nano-banana-2",
    "imageCategory": "surreal",
    "inputSlots": [
      "refs"
    ],
    "inputHint": {
      "ru": "Загрузи фото героя для высокогорного эдиториала",
      "en": "Upload a hero photo for the mountain lake editorial"
    },
    "title": {
      "ru": "Сюрреалистичный эдиториал у горного озера",
      "en": "Alpine lake white yak editorial"
    },
    "lead": {
      "ru": "Зеркальная вода, белый як и высокогорная чистота",
      "en": "Mirror mountain lake, white yak and high-fashion poise"
    },
    "prompt": {
      "ru": "Сюрреалистичный фэшн-эдиториал у зеркального горного озера: модель в лаконичном образе рядом с величественным белым яком на фоне заснеженных вершин, чистый дневной свет, воздушная глубина кадра",
      "en": "A surreal, quiet fashion editorial photograph of a woman asleep on the back of an enormous white yak beside a mountain lake. The yak stands in full side profile facing left, its huge body filling the lower two thirds of the frame, cropped at the upper legs. It has long, silky cream-white hair, yellowing towards the belly and tail, two tall curved grey horns, and a wooden nose ring with a thin black cord. The woman, in her mid-twenties, lies draped over its back from the far side, so only her head, shoulders and arms are visible. Her cheek rests on the fur right of centre, her face towards the camera, eyes closed, lips relaxed. One arm stretches left towards the yak's shoulder, and her other hand rests beside her face with fingers spread on the fur. She has an oval face, light skin, muted brick-red lips and sleek, centre-parted black hair. One very long, tightly bound black ponytail hangs down the yak's flank, opening into a loose tassel of hair near its belly. She wears a plain white long-sleeved top, stacks of glossy amber-brown bangles on both wrists and a small pearl earring. Behind them are dark blue rippled water, low forested hills and a vast, clear blue sky filling the upper frame. Camera & Settings: Medium-format camera, 80mm lens, f/8, ISO 100, 1/500 s, RAW. Straight-on side view, level with the yak's body. Lighting & Mood: Clear, directional sunlight from the upper le"
    }
  },
  {
    "id": "aquamarine-aquarium-cinema",
    "icon": "film",
    "tone": "dark",
    "aspect": "4:3",
    "imageUrl": "/templates/image/28-aquamarine-aquarium-cinema.webp",
    "model": "nano-banana-2",
    "imageCategory": "surreal",
    "inputSlots": [
      "refs"
    ],
    "inputHint": {
      "ru": "Загрузи портрет героя для аквамариновой киносцены",
      "en": "Upload a portrait for the aquamarine cinema scene"
    },
    "title": {
      "ru": "Кинокадр в аквамариновом свете",
      "en": "Aquamarine aquarium cinema frame"
    },
    "lead": {
      "ru": "Сказочное свечение воды и силуэт у стекла",
      "en": "Dreamy underwater aquamarine glow behind glass"
    },
    "prompt": {
      "ru": "Сказочный кинокадр в аквамариновом свете огромного аквариума: бирюзовые блики воды ложатся на лицо и одежду героя, мягкое сияние, глубокая киношная перспектива, эффект 35мм плёнки",
      "en": "A little girl in a dark green velvet dress and white tights stands with her back to us, small and perfectly centered, in front of a huge glowing restaurant aquarium that fills the whole wall. Behind her back she hides a large pair of scissors gift-wrapped tightly in glossy red paper, the two round finger loops and two long pointed blades clearly readable, a gold bow on top. Inside the tank, one enormous dark blue lobster faces her through the glass at her eye level, both big claws raised and held shut by thick yellow rubber bands. The dining room around her is almost black, lit only by the blue-green glow of the water. Symmetrical, straight-on, 35mm film still, subtle grain, silent and tender."
    }
  },
  {
    "id": "street-flash-balaclava",
    "icon": "image",
    "tone": "dark",
    "aspect": "3:4",
    "imageUrl": "/templates/image/29-street-flash-balaclava.webp",
    "model": "nano-banana-2",
    "imageCategory": "viral",
    "title": {
      "ru": "Дерзкий стрит-эдиториал со вспышкой",
      "en": "Bold flash street editorial"
    },
    "lead": {
      "ru": "Ночная улица, жёсткая вспышка и дерзкий образ",
      "en": "Night street direct flash, bold urban attitude"
    },
    "prompt": {
      "ru": "Дерзкий ночной стрит-эдиториал с прямой вспышкой: выразительный уличный образ в балаклаве, резкий передний план и глубокая городская тень сзади, живая документальная фактура, вирусная фэшн-съёмка",
      "en": "Direct on-camera flash photograph at night, raw editorial street style. In the left foreground, very close to the camera, a real adult jaguar faces the lens, head and chest filling the lower left half of the frame, mouth wide open in a snarl, sharp fangs, pink tongue, intense amber eyes. It wears a chunky cream off-white rib-knit wool balaclava custom-fitted to a big cat's skull: two rounded furry ears fully outside through knitted ear holes, two almond-shaped eye openings with ribbed edges, one large front opening leaving the whole muzzle, black nose and long white whiskers free, thick folded ribbed collar around the neck. Golden coat with black rosettes on the chest and shoulders. Behind it on the right, about ten meters away, an empty parked car engulfed in orange flames, thick black smoke rising. Background: French suburban housing estate, tall concrete apartment blocks, a few lit windows, dark navy night sky, cracked wet asphalt reflecting the fire. Hard white flash on the jaguar, crisp fur and wool detail, sharp shadow, fast light falloff, deep blacks, orange fire glow on the smoke and buildings. 28mm lens, low angle at animal eye level, high contrast, fine film grain, a few floating embers. No people, no text, no logos. Animal anatomy only."
    }
  },
  {
    "id": "avant-garde-color-trail",
    "icon": "user",
    "tone": "dark",
    "aspect": "3:4",
    "imageUrl": "/templates/image/30-avant-garde-color-trail.webp",
    "model": "nano-banana-2",
    "imageCategory": "fashion",
    "inputSlots": [
      "refs"
    ],
    "inputHint": {
      "ru": "Загрузи фото героя для фэшн-кадра с цветным шлейфом",
      "en": "Upload a hero photo for the color-trail fashion shot"
    },
    "title": {
      "ru": "Авангардный фешн с цветным шлейфом",
      "en": "Avant-garde fashion color motion trail"
    },
    "lead": {
      "ru": "Длинная выдержка, шлейф синего, мадженты и янтаря",
      "en": "Long-exposure color light trail in blue, magenta & amber"
    },
    "prompt": {
      "ru": "Авангардный фэшн-портрет на длинной выдержке: резкий фокус на герое в центре и живописный динамичный цветовой шлейф в оттенках синего, мадженты и янтаря, студийный глянец, ощущение движения",
      "en": "High-end avant-garde fashion editorial photography, blending the sophisticated aesthetics of high-fashion magazine Arabia and GQ Arabia magazine. An elegant woman captured in side profile, facing right, wearing an oversized midnight navy blue sculptural thobe with a high neckline, voluminous flowing sleeves and luxurious matte fabric. Sleek dark hair styled in a low tight bun, minimalist black angular sunglasses, subtle gold earrings. Minimalist studio setting with a seamless cool pale blue-grey background. Sophisticated three-quarter-length composition with generous negative space above and around the model. Abstract chromatic motion blur enveloping the lower half of the silhouette, creating soft, diffused clouds of electric blue, violet, magenta, peach and warm amber-orange. Organic optical color bleeding, dreamy gradients, atmospheric light diffusion and analog film grain. The model's face, sunglasses and upper silhouette remain sharp and naturally realistic, while the flowing garment gradually dissolves into colorful photographic motion trails. Soft directional studio lighting, deep navy shadows, refined contrast, subtle 35mm film texture. Experimental fashion photography, artistic long-exposure effect, understated luxury, contemporary art direction, sophisticated and mysterious atmosphere. Authentic photographic realism, natural skin texture, elegant proportions. No neon o"
    }
  },
  {
    "id": "desert-minimal-atelier",
    "icon": "layout",
    "tone": "light",
    "aspect": "4:3",
    "imageUrl": "/templates/image/31-desert-minimal-atelier.webp",
    "model": "nano-banana-2",
    "imageCategory": "editorial",
    "title": {
      "ru": "Белое ателье в красной пустыне",
      "en": "White minimal atelier in red desert"
    },
    "lead": {
      "ru": "Архитектурный минимализм под кобальтовым небом",
      "en": "Sculptural white architecture under cobalt desert sky"
    },
    "prompt": {
      "ru": "Минималистичная архитектурная сцена: белоснежный монолитный павильон-ателье посреди терракотово-красной пустыни под идеально чистым кобальтовым небом, жёсткие геометрические тени полуденного солнца, люксовый бренд-сет",
      "en": "Editorial fashion campaign photograph, a roofless white-washed Mediterranean atelier made of four tall smooth white walls standing alone on a flat red-orange rock desert, rust-colored mesas in the distance, the pale stone floor inside open to the sky, a mature olive tree with a gnarled trunk and silvery-green leaves growing through an opening in the floor, a single long low ochre leather daybed centered beneath it, hard vertical noon sun drawing razor-sharp geometric shadows of the walls across the floor, deep clean cobalt sky without clouds, high-key luminous atmosphere, centered frontal composition, no people, shot on Phase One medium format digital, 32mm lens, razor-sharp, faithful accurate colors, creamy highlights, clean tones, no film grain, no text, no logos"
    }
  },
  {
    "id": "pastel-lilac-poster",
    "icon": "layout",
    "tone": "light",
    "aspect": "16:9",
    "imageUrl": "/templates/image/32-pastel-lilac-poster.webp",
    "model": "gpt-image-2",
    "imageCategory": "poster",
    "title": {
      "ru": "Иллюстрированный постер в пастели",
      "en": "Pastel lilac illustrated poster"
    },
    "lead": {
      "ru": "Мягкая пастельная графика и чистая композиция",
      "en": "Soft pastel lilac editorial illustration"
    },
    "prompt": {
      "ru": "Стильный иллюстрированный постер в пастельно-сиреневой палитре: мягкие градиенты, выразительная графика персонажей и окружения, чистая журнальная композиция, аккуратная бумажная текстура",
      "en": "A low-angle 35mm digital cartoon shot captures a lone violinist in a long black tailcoat skating slowly across an outdoor ice rink at night while playing his violin, his bow raised and his eyes closed, small clouds of breath drifting from his lips, and in the background a rink janitor in a grey jumpsuit leaning on his push broom beside the boards with a soft smile, listening. The violinist's full figure and both skates are clearly visible, with a long broken reflection gliding out from his blades toward the foreground. Elegant, simplified human proportions, velvety charcoal shadows, pastel-violet broad highlights, and visible sketchy paper textures define both characters and environment. The rink markings curve in arcs behind them, leading the eye toward empty stands, a softly lit entrance and a faint golden glow under bare winter trees. A muted, enormous moon rises through pastel lavender-blue haze above the board line. Warm light from the entrance brushes the violin and one side of the janitor's face, against a color palette of charcoal, violet, ice blue and small golden highlights. The composition is cinematic 16:9 and film-poster-like, radiating gentle beauty, solitude and unexpected audience."
    }
  },
  {
    "id": "retro-digicam-flash-cats",
    "icon": "image",
    "tone": "dark",
    "aspect": "4:3",
    "imageUrl": "/templates/image/33-retro-digicam-flash-cats.webp",
    "model": "nano-banana-2",
    "imageCategory": "viral",
    "inputSlots": [
      "refs"
    ],
    "inputHint": {
      "ru": "Загрузи фото героя или компании для ретро-селфи со вспышкой",
      "en": "Upload a photo for the 2003 flash selfie look"
    },
    "title": {
      "ru": "Неоновое селфи на мыльницу 2003 года",
      "en": "2003 neon digicam flash selfie"
    },
    "lead": {
      "ru": "Ночная вспышка, шум матрицы и вирусный вайб",
      "en": "Direct compact-camera flash, viral retro energy"
    },
    "prompt": {
      "ru": "Вирусное ночное селфи на цифровую мыльницу 2003 года: жёсткая вспышка в лоб, неоновые вывески на фоне, лёгкий цифровой шум, естественный широкоугольный ракурс и дерзкое настроение вечеринки",
      "en": "A low, slightly tilted eye-level group selfie captures five authentic Maine Coon cats arranged as an iconic punk band, styled in miniature black leather punk jackets, studded collars, safety-pin accessories, and chunky silver chains. The feline in the immediate foreground extends its left paw to grip a small silver early-2000s digital camera, which is visible at the frame's lower edge, directing the snapshot. Four other Maine Coons-with varying natural long-haired coats, bushy tails, tufted ears, and proud muzzles-sit and stand in a staggered formation behind, coolly gazing straight into the lens with composed yet rebellious attitudes. Their thick whiskers and shaggy, textured fur display lifelike volume and detail. Behind them, the deep black walls of an underground punk rehearsal room are cluttered with stacked vintage guitar amplifiers, curled guitar cables, and old concert posters. Neon-green accent lighting slashes across the set, casting electric specular highlights and shadow breaks, with subtle smoke trailing through the background, enhancing the moody, low-ceilinged ambiance. Large neon-green distressed 'PAW BAND' lettering glows on the rear wall with early-2000s punk rock flair, backlighting the group. The digital photograph's direct flash overexposes portions of white fur while rendering soft shadows and casting a nostalgic, slightly cool palette with black, silver, "
    }
  },
  {
    "id": "dream-realm-nostalgia",
    "icon": "image",
    "tone": "mid",
    "aspect": "3:4",
    "imageUrl": "/templates/image/34-dream-realm-nostalgia.webp",
    "model": "nano-banana-2",
    "imageCategory": "surreal",
    "inputSlots": [
      "refs"
    ],
    "inputHint": {
      "ru": "Загрузи фото героя для атмосферного плёночного образа",
      "en": "Upload a hero photo for the dreamy nostalgic aesthetic"
    },
    "title": {
      "ru": "Сон в измерении грёз",
      "en": "Dream realm nostalgia"
    },
    "lead": {
      "ru": "Мягкая азиатская ностальгия и плёночное свечение",
      "en": "Soft nostalgic film glow and dreamlike atmosphere"
    },
    "prompt": {
      "ru": "Поэтичный кадр в измерении грёз: мягкое плёночное свечение, тёплые и нефритовые полутона, лёгкий туман, ощущение тихого воспоминания из авторского азиатского кино, деликатное зерно",
      "en": "Create a person sleeping in bed at a dream dimension"
    }
  },
  {
    "id": "alpine-ice-blue-luxury",
    "icon": "user",
    "tone": "light",
    "aspect": "3:4",
    "imageUrl": "/templates/image/35-alpine-ice-blue-luxury.webp",
    "model": "nano-banana-2",
    "imageCategory": "editorial",
    "inputSlots": [
      "refs"
    ],
    "inputHint": {
      "ru": "Загрузи фото героя для зимней альпийской съёмки",
      "en": "Upload a hero photo for the winter alpine shoot"
    },
    "title": {
      "ru": "Альпийский зимний люкс-эдиториал",
      "en": "Alpine ice-blue winter luxury"
    },
    "lead": {
      "ru": "Ледяной голубой, снег и высокая зимняя мода",
      "en": "Glacial ice-blue winter high-fashion editorial"
    },
    "prompt": {
      "ru": "Альпийский зимний люкс-эдиториал в ледяной голубой палитре: герой в объёмном пуховике и зимних аксессуарах среди заснеженных вершин, кристальный солнечный свет, чистые холодные оттенки, уровень обложки глянца",
      "en": "Create an exceptionally sophisticated avant-garde winter fashion editorial photograph for an independent luxury fashion magazine, photographed on location in a remote alpine landscape. SUBJECT: A striking female fashion model with pale natural skin, dark almost black hair, delicate but distinctive facial features, naturally flushed cheeks and an emotionally distant expression. Her appearance should feel unusual, memorable and editorial rather than conventionally commercial. STYLING: She wears an enormous sculptural ivory-white shaggy faux fur coat with extremely long irregular fibres, exaggerated shoulders and an oversized cocoon silhouette. Underneath, a fitted white high-neck bodysuit. Her head is wrapped in a delicate white silk scarf tied loosely underneath the chin, with some dark hair escaping around her face. No jewellery, no visible branding. POSE & BODY LANGUAGE: The model is positioned extremely low to the ground, almost crouching in deep snow. Her upper body leans forward while her head turns sharply towards the distant mountains. One hand disappears completely inside the oversized sleeve. The other lightly touches the snow. Her posture feels instinctive, slightly uncomfortable and sculptural, like a captured moment rather than a rehearsed pose. ENVIRONMENT: An enormous frozen alpine lake surrounded by dense dark evergreen forests. Heavy snow covering the mountains. "
    }
  }
];
