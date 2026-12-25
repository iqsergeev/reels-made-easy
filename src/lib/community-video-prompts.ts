import type { PromptTemplate } from "./prompt-templates";

/** 16 про-промптов и таймкод-раскадровок для видео (раскадровки, референс-лист, говорящий маскот, перенос движения, хуки). */
export const COMMUNITY_VIDEO_PROMPTS: PromptTemplate[] = [
  {
    "id": "clocktower-duel-storyboard",
    "icon": "film",
    "tone": "dark",
    "aspect": "16:9",
    "duration": 15,
    "videoUrl": "/templates/video/39-clocktower-duel-storyboard.mp4",
    "posterUrl": "/templates/video/39-clocktower-duel-storyboard.webp",
    "model": "seedance-2-6",
    "category": "pro-prompts",
    "inputSlots": [
      "imageRefs"
    ],
    "inputHint": {
      "ru": "Загрузи референс-кадры героев и локации (до 10 фото)",
      "en": "Upload character and location reference images"
    },
    "title": {
      "ru": "Дуэль в падающей часовой башне",
      "en": "Falling clocktower duel storyboard"
    },
    "lead": {
      "ru": "Таймкод-раскадровка: мечник и боец с молотом",
      "en": "Timecode storyboard: swordsman vs hammer fighter"
    },
    "prompt": {
      "ru": "Динамичная рисованная экшн-раскадровка по таймкодам: дуэль мечника в маске и бойца с массивным молотом внутри рушащейся часовой башни. [0-3с] Камера скользит между гигантскими шестернями, искры от столкновения оружия. [3-7с] Башня накреняется, герои отталкиваются от падающих балок в замедленном кадре. [7-12с] Финальный удар молота разбивает циферблат, свет прорывается сквозь пыль. [12-15с] Резкий крупный план на маску мечника.",
      "en": "FALLING HOUR Loose hand-drawn 2D animation, drawn on paper by one artist with a quick hand. Thin dark brown pencil lines, uneven, a little crooked, open in places, and only as many as needed. Long lean bodies, small heads, large hands and shoes, big simple shapes of cloth. Flat, quiet, slightly dusty colours with one single shadow tone and a slightly soft shadow edge. Backgrounds painted with a wide wet brush, softer and emptier than the people. Warm amber evening light against deep teal shade, and a thin warm light edge around the people at all times. In fast movement the drawings stretch and smear like rubber and snap back into shape. One 40-second film, landscape 16:9. An old, empty clock tower is falling over, and Daniel has forty seconds: he has to win the fight inside it, and stop the tower before it reaches the tiny noodle stall below. The fight never stops while the room turns: first the floor is a floor, then a slope, then the clock itself is the floor, then the outside of the tower is a road. CAST AND THINGS <<<image_1>>> is Daniel. Lean, olive green pointed hood and long split olive green coat, smooth black mask with one thin vertical green line, two long black scarf tails, dark gloves that cover all fingers, dark boots, one katana in a black scabbard on his left hip. Olive green belongs only to him. He is calm and quick, and he is the stronger one. He fights with hands and feet; the sword stays in the scabbard until 33.8 seconds. His hood stays up and the mask ..."
    }
  },
  {
    "id": "temple-stairs-motion-transfer",
    "icon": "film",
    "tone": "dark",
    "aspect": "16:9",
    "duration": 12,
    "videoUrl": "/templates/video/40-temple-stairs-motion-transfer.mp4",
    "posterUrl": "/templates/video/40-temple-stairs-motion-transfer.webp",
    "model": "seedance-2-fast",
    "category": "pro-prompts",
    "inputSlots": [
      "videoRefs",
      "imageRefs"
    ],
    "inputHint": {
      "ru": "Загрузи референс-видео танца и фото героя для замены",
      "en": "Upload a dance reference video and hero photo"
    },
    "title": {
      "ru": "Перенос танца на лестницу храма",
      "en": "Temple stairs dance motion transfer"
    },
    "lead": {
      "ru": "Перенос движения под референс-видео с фонарями",
      "en": "Motion transfer onto lantern-lit temple stairs"
    },
    "prompt": {
      "ru": "Перенос движения: точно повтори хореографию и ритм камеры из референс-видео, заменив главного танцора на героя с фото. Локация - каменная лестница вечернего храма с тёплыми бумажными фонарями, живая ткань одежды и естественные тени от огней.",
      "en": "Use @Video as the primary motion reference. Preserve the original STORM II synchronized choreography, group formations, body movements, timing, rhythm, pacing and camera movement as faithfully as possible. Do not invent new choreography, walking or posing. Replace the central performer with <<<image_1>>>. Keep his face, identity, body proportions and appearance consistent throughout. He wears a black Yakuza-inspired suit, black shirt and black sunglasses. Use <<<image_2>>> as the location and group-style reference. Rebuild the scene on the Japanese temple staircase at night, with wet stone steps, warm lanterns, mist and cinematic reflections. The surrounding dancers wear matching white suits with black shirts and black ties while maintaining the original formations and synchronized movements. Photorealistic cinematic music-video look. Preserve the original camera movement and framing. Prioritize the original synchronized dance choreography above all other changes. No face morphing, identity drift, distorted bodies, extra limbs, floating feet or random movements."
    }
  },
  {
    "id": "golden-glasses-fireworks",
    "icon": "film",
    "tone": "dark",
    "aspect": "21:9",
    "duration": 6,
    "videoUrl": "/templates/video/41-golden-glasses-fireworks.mp4",
    "posterUrl": "/templates/video/41-golden-glasses-fireworks.webp",
    "model": "seedance-2-pro",
    "category": "pro-prompts",
    "inputSlots": [
      "imageRefs"
    ],
    "inputHint": {
      "ru": "Загрузи референс лица и стиля (1-3 фото)",
      "en": "Upload 1-3 face and style reference images"
    },
    "title": {
      "ru": "Отражение салюта в золотых очках",
      "en": "Fireworks reflected in golden glasses"
    },
    "lead": {
      "ru": "Сверхкрупный нижний ракурс и рукописная анимация",
      "en": "Extreme low-angle close-up, hand-painted animation"
    },
    "prompt": {
      "ru": "Кинематографичная живописная анимация в формате 21:9: сверхкрупный нижний ракурс ниже линии носа, камера смотрит вверх на золотые очки. В линзах чётко отражаются танцующие силуэты и вспышки ночного салюта, тёплые золотые блики переливаются по оправе.",
      "en": "Cinematic moving hand-painted animation. Recreate precisely the OBLIQUE LOW-ANGLE framing of <<<image_1>>>. Camera below the man's nose, aiming up from his left cheek, the bridge of his nose sticking up prominently at the lower right, tilted diagonal brow line. Extreme close-up of Difros turning his head just a few degrees into the light. The screen-left ear side of his curls spills into the frame, both round lenses are visible in their entirety. Left lens near center-left fills 72 percent of frame HEIGHT. Right lens in perspective occupies 54 percent height at screen RIGHT. The gold bridge angles upward toward the right. Only the nose, brows, a few voluminous golden curls, and the TWO RUBY LENSES of his small thin gold spectacles are in frame for the whole shot. Asymmetric, slightly canted, no frontal view. No mouth, no chin. Never pull back. Match the detailed face rendering and dimensional planes of <<<image_2>>>: strong painted warm highlights on the ridge of the angular nose and sculpted brow, tiny freckles, flowing golden curls at the left temple, shadows of deep cool midnight BLUE across most of the face. See the character poster <<<image_3>>> only for Difros' hair and glasses. High-end painterly 3D fantasy character animation with elegant tapered value shapes, vivid black shadows and warm glimmers of reflected light, beautiful glossy curved oxblood glass. Inside the larger near lens is the clear reflection from <<<image_1>>>. Two sharp black silhouettes, a man in a..."
    }
  },
  {
    "id": "fabric-room-projection",
    "icon": "mic",
    "tone": "dark",
    "aspect": "9:16",
    "duration": 12,
    "videoUrl": "/templates/video/42-fabric-room-projection.mp4",
    "posterUrl": "/templates/video/42-fabric-room-projection.webp",
    "model": "muse-video-2",
    "category": "pro-prompts",
    "inputSlots": [
      "firstFrame"
    ],
    "inputHint": {
      "ru": "Загрузи фото героя как первый кадр",
      "en": "Upload hero photo as first frame"
    },
    "sound": true,
    "title": {
      "ru": "Герой в комнате со своей проекцией",
      "en": "Hero lit by giant self-projection"
    },
    "lead": {
      "ru": "Вертикальный арт-ролик 9:16 со светом проектора",
      "en": "Vertical 9:16 art film in fabric room with projection"
    },
    "prompt": {
      "ru": "Вертикальный арт-ролик 9:16: герой стоит в минималистичной комнате со стенами из полупрозрачной белой ткани, освещённой только гигантской кинопроекцией самого себя. Медленный наезд камеры, мягкое колыхание ткани, выразительный контраст света и тени, атмосферный звук.",
      "en": "REFERENCES Your photo: Hero, a woman or a man as the photo shows. The photo defines the hair, the build and the face only, for the small real Hero and for the giant Hero in the projected footage. The real Hero is always small, about one sixth of the frame height, seen from behind or from the side; the giant Hero is soft, grainy, tinted and never looks into the lens; the pose, clothes, background, light and image quality of the photo are not inherited. The haircut, a beard and glasses of the photo stay, unless a shot names sunglasses. FORMAT: A vertical 9:16 film shot on pushed 35mm inside a black studio with no visible walls. In the middle of the dark stands a room made of three tall sheets of white cloth, open toward us, like a paper lantern. The only light in the film is what a film projector throws onto that cloth: grainy, scratched, flickering 16mm footage tinted one colour, a cold blue-green. Its spill lights Hero, the floor and the dust in the beam. Everything outside the cloth room is black, and black fills at least a third of every frame. Colours: black, blue-green light, and the white of the cloth and of Hero's clothes. THE DEVICE: Hero stands inside Hero's own home movie. On the cloth walls, four times Hero's height, runs old footage of Hero: the eyes, the back of the neck, the hands, the laugh, filmed carelessly by someone who knew Hero, soft and shaky and never posed. The real Hero is tiny underneath it. Each time the projector clacks, the footage changes. CHAR..."
    }
  },
  {
    "id": "venice-artists-duel",
    "icon": "film",
    "tone": "dark",
    "aspect": "16:9",
    "duration": 15,
    "videoUrl": "/templates/video/43-venice-artists-duel.mp4",
    "posterUrl": "/templates/video/43-venice-artists-duel.webp",
    "model": "seedance-2-pro",
    "category": "pro-prompts",
    "inputSlots": [
      "imageRefs"
    ],
    "inputHint": {
      "ru": "Загрузи референс-лист двух персонажей",
      "en": "Upload a two-character reference sheet"
    },
    "title": {
      "ru": "Аниме-дуэль художников в Венеции",
      "en": "Venice anime duel of master artists"
    },
    "lead": {
      "ru": "Динамичная 2D-битва кистью и чертежами над каналами",
      "en": "2D anime clash over Venetian canals"
    },
    "prompt": {
      "ru": "Эпичная 2D-аниме дуэль в вечерней Венеции: два легендарных мастера сражаются на мостах и гондолах, их мазки туши и механические чертежи оживают в воздухе. [0-5с] Встреча на мосту под закатным небом. [5-10с] Волна туши сталкивается с золотой геометрией механизмов. [10-15с] Пролёт камеры над каналом и финальный стоп-кадр.",
      "en": "SOUND. Japanese dialogue leads, effects duck under speech. Brush rips, pounding surf, wings cracking, gears shrieking. No music. After final impact, quiet drips and canvas flutter. REFERENCES. @image1 left is Katsushika Hokusai, right is Leonardo da Vinci. Match these elderly faces, clothes and builds throughout. 45-second hand-drawn anime duel in Venice. Their drawings become real. Their most violent clash accidentally makes a masterpiece together. CHARACTERS. Hokusai, gray topknot, navy kimono, right-hand brush, elderly raspy Edo drawl. Leonardo, white beard, burgundy beret and cloak, left-hand quill, resonant older baritone. No blood. Nobody else. Damage stays. EDITING. 26 hard cuts on motion. Hokusai attacks right, Leonardo left. Fast counters, weighty recoil. Hold contact for two frames then explode. Copper sunset throughout. LOOK. Hand-drawn 2D action anime. Dramatic foreshortening, tapered lines, angular shadows, violent smears, debris in deep parallax. Green-gray canal, indigo ink, ivory foam, bronze gears. No captions or lettering. SHOTS. 1 (0-1s) WATERLINE EXTREME CLOSE tracking. Hokusai's brush already knifes through water beside his racing skiff. An indigo breaker snaps upward. 2 (1-2.4s) LOW chase over Leonardo's glider wing. He rolls through a gap. The missed wave pulverizes the stone railing inches behind him. 3 (2.4-4.4s) FRONT CLOSE ride the banking glider. Leonardo grins through spray, mouth clear. A moored ship's enormous blank cream sail behind. LEONARD..."
    }
  },
  {
    "id": "lighthouse-sea-serpent",
    "icon": "film",
    "tone": "dark",
    "aspect": "9:16",
    "duration": 15,
    "videoUrl": "/templates/video/44-lighthouse-sea-serpent.mp4",
    "posterUrl": "/templates/video/44-lighthouse-sea-serpent.webp",
    "model": "happywan",
    "category": "pro-prompts",
    "inputSlots": [
      "imageRefs"
    ],
    "inputHint": {
      "ru": "Загрузи 1-5 референс-кадров героя и локации",
      "en": "Upload 1-5 reference images for character and scene"
    },
    "title": {
      "ru": "Ночной побег к маяку от морского змея",
      "en": "Night escape to lighthouse from sea serpent"
    },
    "lead": {
      "ru": "Вертикальный 9:16 хоррор с лучом маяка и штормом",
      "en": "Vertical 9:16 night horror with storm and lighthouse beam"
    },
    "prompt": {
      "ru": "Вертикальный ночной хоррор 9:16: рыбак бежит по мокрому каменному пирсу к светящемуся маяку во время шторма, за его спиной из чёрных волн поднимается гигантский силуэт морского змея. Камера дрожит от бега, вращающийся луч маяка выхватывает брызги дождя и чешую монстра.",
      "en": "SCENE CONTEXT A 30-second night horror chase at sea, vertical 9:16: in thick fog, a lone fisherman in a small, rusty trawler runs for a far lighthouse, chased by a colossal sea serpent, until the lighthouse's beam ends it. Each time the serpent appears, the boat's lights black out, and a growing panic fills the fog with red mist, red eyes and whispers. Eight shots, real night footage. ACTIVE REFERENCES <<<image_1>>> - THE FISHERMAN, the only person in this film: his face, his hair and his clothes as in <<<image_1>>>. His face 100% per reference, front and profile: green-grey eyes behind round, thin black metal-framed glasses, worn in every shot; a short brown beard and moustache; brown hair pulled back into a bun at the back of his head, a few loose strands at the sides. His clothes as on the front and the back: a worn mustard-yellow oilskin jacket, hip-length, its yellow hood down on his shoulders, a dark high collar under it; over the jacket a dark brown waxed-canvas harness vest with yellow-edged shoulder straps, brown webbing straps crossing in an X on his back, a steel buckle and hook at the chest and a reel of coloured line on a webbing belt; yellow rubber gloves; navy work trousers; black rubber boots with tan soles. Identity and clothes 100% per reference; the sheet layout, the grey studio backdrop and the studio light are ignored. <<<image_2>>> - THE SEA SERPENT, only one in the whole film: a long serpent of dark charcoal-grey scales with darker edges; a heavy, cr..."
    }
  },
  {
    "id": "crowd-head-turn-hook",
    "icon": "film",
    "tone": "dark",
    "aspect": "16:9",
    "duration": 6,
    "videoUrl": "/templates/video/45-crowd-head-turn-hook.mp4",
    "posterUrl": "/templates/video/45-crowd-head-turn-hook.webp",
    "model": "seedance-2-pro",
    "category": "pro-prompts",
    "inputSlots": [
      "firstFrame"
    ],
    "inputHint": {
      "ru": "Загрузи исходное фото героя на фоне людей",
      "en": "Upload a photo of the hero in front of a crowd"
    },
    "title": {
      "ru": "Синхронный поворот толпы в камеру",
      "en": "Viral hook: crowd turns heads in unison"
    },
    "lead": {
      "ru": "Психологический 1-шотовый хук со статичной камерой",
      "en": "Static locked-off camera psychological viral hook"
    },
    "prompt": {
      "ru": "Абсолютно статичная камера на штативе, ноль движения объектива. Ночь. На переднем плане неподвижно стоит герой с бесстрастным выражением лица и смотрит прямо в камеру. Через 2 секунды вся толпа на заднем плане замирает и синхронно, резко поворачивает головы прямо в объектив.",
      "en": "Static locked-off camera, absolutely no camera movement. Night. A young woman stands motionless in the foreground, expressionless, looking at the camera. Behind her stands a crowd of women with large white flowers on their heads. During the first three seconds the people in the background slowly tilt and turn their heads away and downward, their flowers drooping. Then, suddenly and all at the same instant, every person in the background snaps their head up and stares straight into the camera. The woman in the foreground never moves. Eerie, unsettling, quiet. Keep the lighting, colors and analog film grain of the original photo."
    }
  },
  {
    "id": "surreal-gravity-descent",
    "icon": "film",
    "tone": "dark",
    "aspect": "16:9",
    "duration": 8,
    "videoUrl": "/templates/video/46-surreal-gravity-descent.mp4",
    "posterUrl": "/templates/video/46-surreal-gravity-descent.webp",
    "model": "happywan",
    "category": "pro-prompts",
    "inputSlots": [
      "imageRefs"
    ],
    "inputHint": {
      "ru": "Загрузи 2 фото героя (крупный план и в полный рост)",
      "en": "Upload 2 reference photos of the hero"
    },
    "title": {
      "ru": "Сюрреалистичное падение в темноту",
      "en": "Surreal gravity descent into darkness"
    },
    "lead": {
      "ru": "Непрерывный 8-секундный кадр с гигантским двойником",
      "en": "Continuous 8s cinematic descent with giant twin"
    },
    "prompt": {
      "ru": "Единый непрерывный 8-секундный кинокадр стремительного свободного падения в сюрреалистичную темноту: волосы и одежда развеваются от потока воздуха, вокруг проносятся мягкие лучи света. В глубине бездны проявляется гигантская версия самой героини, которая спокойно наблюдает и протягивает ладонь, чтобы поймать её.",
      "en": "Create a single continuous 8-second cinematic live-action shot of an extremely fast gravitational descent into an increasingly dark surreal dimension. NO CUTS. ONE CONTINUOUS PHYSICAL CAMERA MOVEMENT. <<<image_1>>> establishes the opening composition, falling woman, character identity, champagne silk dress, environment and photographic texture. <<<image_2>>> establishes the extraordinary scale relationship between the falling woman, her enormous observing face and her gigantic approaching hand during the second half of the shot. Both women are the same person at radically different physical scales. PRIORITY - PHYSICAL CAMERA MOVEMENT The camera operator is physically falling through the abyss alongside the woman, descending at extreme velocity like a rocket. Powerful gravitational acceleration, violent air resistance, continuous irregular handheld vibration, uncontrolled lateral displacement, reactive tracking, angular corrections and physical inertia. The operator struggles to keep the falling woman inside the composition. The camera must travel an enormous physical distance through the environment. The original background continuously disappears upwards, revealing completely new regions of darkness below. 0.0-2.5 SECONDS - EXTREME DESCENT Begin immediately with the woman already falling at tremendous speed through the monumental luminous dimension of <<<image_1>>>. Her body is naturally reclined on her back, champagne silk dress violently fluttering upwards, dark hair st..."
    }
  },
  {
    "id": "frame-stealing-demon",
    "icon": "film",
    "tone": "dark",
    "aspect": "16:9",
    "duration": 15,
    "videoUrl": "/templates/video/47-frame-stealing-demon.mp4",
    "posterUrl": "/templates/video/47-frame-stealing-demon.webp",
    "model": "seedance-2-pro",
    "category": "pro-prompts",
    "title": {
      "ru": "Фотограф против демона в парке",
      "en": "Photographer vs frame-stealing demon"
    },
    "lead": {
      "ru": "Экшн с эффектом выпадения кадров и вспышками камеры",
      "en": "Action animation with dropped-frame glitch and flash"
    },
    "prompt": {
      "ru": "Динамичная анимация «Демон, крадущий кадры»: фотограф в светло-мятном плаще с механической моментальной камерой сталкивается с теневым демоном в ночном парке аттракционов. Каждый щелчок вспышки на секунду замораживает монстра и создаёт стильный эффект выпадения кадров, неоновые огни каруселей вспыхивают в тумане.",
      "en": "The Demon That Steals Frames. An adult photographer with copper curls, pale mint raincoat and a square mechanical instant camera confronts a towering headless demon made of floating black rectangular shards. A deserted amusement park at sunset. A bright yellow carousel horse and a slowly spinning Ferris wheel anchor the geography. A deliberate missing moment is shown by the demon snapping to a new pose as a thin strip of the scenery disappears into its body. Only the demon skips. Keep the photographer moving smoothly. Locked wide view. A paper cup falls from a bench. Before it lands the demon jumps from the distant wheel to the photographer's shoulder. The cup hangs in space. He ducks as a black arm scythes past and removes a strip of the carousel. Tracking through spinning horses, he fires the shutter. An instant print slides out showing the missing motion of the arm. He tilts the print and the captured arm sweeps back across the real scene, knocking the demon away. He races up the stalled ride, taking two more pictures as shards close around him. The demon steals the ground beneath his shoes. Falling, he fans the three prints open. All stolen movements rush back together. The carousel spins, a luminous ribbon of recovered scenery winds the demon back into one black rectangle inside a photograph. Return to the opening angle. The cup finally hits the pavement. The photograph casts a long moving shadow. Shutter clicks, film rollers, wind, rides creaking, abrupt pockets of s..."
    }
  },
  {
    "id": "shadow-katana-five-acts",
    "icon": "film",
    "tone": "dark",
    "aspect": "16:9",
    "duration": 15,
    "videoUrl": "/templates/video/48-shadow-katana-five-acts.mp4",
    "posterUrl": "/templates/video/48-shadow-katana-five-acts.webp",
    "model": "seedance-2-pro",
    "category": "pro-prompts",
    "title": {
      "ru": "Самурайское аниме в 5 актах",
      "en": "Dark samurai anime in 5 timecoded acts"
    },
    "lead": {
      "ru": "Тёмное фэнтези по таймкодам о проклятой чёрной катане",
      "en": "Timecoded dark fantasy samurai anime storyboard"
    },
    "prompt": {
      "ru": "Кинематографичное тёмное самурайское аниме по таймкодам в эстетике традиционной японской графики: [0-3с] Туманный бамбуковый лес, силуэт ронина обнажает проклятую чёрную катану. [3-6с] Тени сгущаются вокруг клинка. [6-9с] Молниеносный рывок под дождём. [9-12с] Разрез рассекает падающие листья и молнию. [12-15с] Тишина и крупный план глаз самурая.",
      "en": "Create a 45-second cinematic dark fantasy samurai anime titled “Kage no Tsurugi - The Sword of Shadows”, set in feudal Japan. Traditional Japanese seinen manga illustration, fully colored, mature character design, expressive hand-drawn ink lines, detailed cross-hatching, watercolor textures, realistic anatomy, dramatic shadows and sophisticated cinematic animation. A dark, melancholic, mysterious and emotionally intense atmosphere. Desaturated colors, charcoal gray, deep indigo, earthy brown and contrasting crimson red. Beautiful traditional Japanese landscapes, atmospheric fog, rain, ancient temples and dramatic lighting. MAIN CHARACTER: Renjiro Kuroda, a 34-year-old wandering samurai, tall, lean and muscular, with long, slightly messy black hair reaching below his shoulders, partially tied behind his head, loose strands covering his face. Masculine angular facial features, sharp jawline, subtle beard, a small scar crossing his left eyebrow and narrow, intimidating dark eyes carrying profound sadness. He wears an elegant, slightly torn black kimono with subtle traditional Japanese embroidery, dark hakama trousers, weathered white bandages around his forearms and a long, oversized, distressed gray cloak flowing dramatically in the wind. No armor, no helmet. His presence is intimidating, mysterious and charismatic. Maintain absolute character consistency throughout every scene. 00-07 SECONDS - THE DISCOVERY During a violent thunderstorm, Renjiro enters an abandoned mountain..."
    }
  },
  {
    "id": "compass-mermaid-short-film",
    "icon": "film",
    "tone": "dark",
    "aspect": "16:9",
    "duration": 24,
    "videoUrl": "/templates/video/49-compass-mermaid-short-film.mp4",
    "posterUrl": "/templates/video/49-compass-mermaid-short-film.webp",
    "model": "seedance-2-6",
    "category": "pro-prompts",
    "inputSlots": [
      "imageRefs"
    ],
    "inputHint": {
      "ru": "Загрузи 2 референс-фото: рыбака и русалки",
      "en": "Upload 2 reference images: fisherman and mermaid"
    },
    "title": {
      "ru": "Мини-фильм: рыбак, компас и русалка",
      "en": "6-shot 35mm short film: fisherman & mermaid"
    },
    "lead": {
      "ru": "6 сцен по 4 секунды на 35мм плёнку по 2 референсам",
      "en": "6 shots, 4s each, 35mm cinema look from 2 refs"
    },
    "prompt": {
      "ru": "Кинематографичный мини-фильм из 6 склеек на 35мм плёнку. Рыбак с первого референса в штормовом море роняет старинный латунный компас за борт. [Кадр 1-2] Лодка качается на тёмных волнах, компас уходит на глубину. [Кадр 3-4] Под водой русалка со второго референса ловит компас среди лучей света. [Кадр 5-6] Она всплывает у борта лодки в предрассветном тумане и возвращает компас вместе со светящейся жемчужиной.",
      "en": "A 30-second cinematic live-action short film, 6 shots, 5 seconds each, 35mm film look. The fisherman is the man in the first reference image. The mermaid is the woman in the second reference image. Keep their faces and clothing identical in every shot. No spoken words, no subtitles, only sea sounds, soft orchestral music and a gentle wordless female humming. Shot 1 (0-5s): golden sunset at sea, the fisherman on a small wooden boat, the boat rocks and an old brass compass slips from his hand into the water. Shot 2 (5-10s): underwater, the brass compass slowly sinks through deep blue water with light rays and bubbles, an emerald tail passes behind. Shot 3 (10-15s): underwater close-up, the mermaid gently catches the compass, looks at it with curiosity, then looks up toward the surface. Shot 4 (15-20s): moonlit calm night, the fisherman sits sadly in his boat, the water beside him begins to glow and ripple. Shot 5 (20-25s): the mermaid rises from the moonlit water and offers him the compass, their eyes meet, gentle smiles. Shot 6 (25-30s): wide shot, her tail splashes and disappears, the fisherman holds the compass with one white pearl on it, camera slowly rises."
    }
  },
  {
    "id": "talking-mascot-whiteboard",
    "icon": "mic",
    "tone": "dark",
    "aspect": "16:9",
    "duration": 10,
    "videoUrl": "/templates/video/50-talking-mascot-whiteboard.mp4",
    "posterUrl": "/templates/video/50-talking-mascot-whiteboard.webp",
    "model": "muse-video-2",
    "category": "pro-prompts",
    "inputSlots": [
      "firstFrame"
    ],
    "inputHint": {
      "ru": "Загрузи фото персонажа/маскота - звук включится автоматически",
      "en": "Upload a mascot photo - built-in sound turns on automatically"
    },
    "sound": true,
    "title": {
      "ru": "Говорящий маскот у пустой доски",
      "en": "Talking mascot at empty whiteboard"
    },
    "lead": {
      "ru": "Экспертный и брендовый формат со звуком и мимикой",
      "en": "Cinematic talking mascot with sound for brand reels"
    },
    "prompt": {
      "ru": "Снято как крупнобюджетный голливудский фильм с живым кинематографичным светом и чистым звуком: харизматичный маскот в очках с референса стоит у пустой белой маркерной доски, уверенно жестикулирует, смотрит прямо в камеру и живо объясняет главную идею зрителю. Естественная мимика, плавное движение рук, глубина резкости.",
      "en": "Shot as a major studio $500M-budget movie, Michael B. Jordan quality, that opens up a whole new world. Realistic, cinematic and entertaining. Mo, the small round light-green plush character in the reference image - match him exactly, same character, same kit: Burberry Oxford sunglasses in regular fit, never oversized, and a floating gold Cuban chain where his neck would be; no redesign, no wrist chains, no rings, no fingertip caps - is seated in a big chair in a warm room, talking warmly to camera like he is explaining something to family, gentle gestures. A plain dark board stands beside the chair and must stay completely BLANK, with no graphics, no text, no numbers on it. Handheld tracking, anamorphic, grounded physics, single continuous take, native 16:9. No readable text or numbers."
    }
  },
  {
    "id": "runaway-shadow-comedy",
    "icon": "film",
    "tone": "dark",
    "aspect": "16:9",
    "duration": 15,
    "videoUrl": "/templates/video/51-runaway-shadow-comedy.mp4",
    "posterUrl": "/templates/video/51-runaway-shadow-comedy.webp",
    "model": "seedance-2-pro",
    "category": "pro-prompts",
    "inputSlots": [
      "imageRefs"
    ],
    "inputHint": {
      "ru": "Загрузи референс-листы персонажа и стиля (опционально)",
      "en": "Upload character/style reference sheets (optional)"
    },
    "title": {
      "ru": "Девушка на поезде и её сбежавшая тень",
      "en": "Runaway shadow 2D poster comedy"
    },
    "lead": {
      "ru": "Комедийная 2D-анимация из 5 сцен в стиле винтажного плаката",
      "en": "5-shot hand-drawn 2D vintage-poster comedy"
    },
    "prompt": {
      "ru": "Комедийная рисованная 2D-анимация из 5 сцен в стиле винтажного европейского плаката: девушка в последнюю секунду запрыгивает в уходящий поезд, но её собственная тень остаётся на перроне! Тень паникует, спрыгивает с платформы и комично мчится по крышам, проводам и улицам города, чтобы догнать хозяйку на следующей станции.",
      "en": "GROUNDED - 15 s hand-drawn comedy, 5 shots: RUNNING LATE. A woman catches her train but her SHADOW misses it and chases the train across the whole city. Image 1 is the woman, image 2 her shadow, image 3 the train, image 4 the platform, image 5 the houses, image 6 the city, image 7 the carriage. They set looks, colours and drawing style only; the sheets are never shown and no shot copies their layout. THE WOMAN, 25, unhurried: navy blunt fringe, one long braid with mustard cords, cream cape-coat with navy sun-ray border, very wide orange and navy trousers, mustard boots. After shot 1 she has NO shadow until the very end. THE SHADOW: there is only ONE. Her exact silhouette, one flat solid navy shape, no face, no eyes, no clothes colours. It always lies FLAT on a surface like paint: door, floor, wall, roof, water. It never becomes a solid person. Stubborn, frantic. As the sun sinks it grows longer, so it catches up. THE TRAIN: one orange train with a cream stripe, round windows, cream doors. DIRECTION: the train and the shadow always move to the RIGHT. Sun low on the left. Nobody else anywhere. STYLE: exactly the drawing of the images: vintage silkscreen poster in motion, NO outlines, crisp flat cut shapes of orange, apricot, cream and midnight navy, a little mustard. No black, no red, no green, no gradients, no glow, no 3D. Snappy poses on twos, ones for the fastest moves. Clean shapes, no smears, no ghost copies, no extra limbs. CAMERA: a new angle and one bold move per sho..."
    }
  },
  {
    "id": "camera-dance-motion",
    "icon": "film",
    "tone": "dark",
    "aspect": "16:9",
    "duration": 10,
    "videoUrl": "/templates/video/52-camera-dance-motion.mp4",
    "posterUrl": "/templates/video/52-camera-dance-motion.webp",
    "model": "seedance-2-fast",
    "category": "pro-prompts",
    "inputSlots": [
      "videoRefs",
      "imageRefs"
    ],
    "inputHint": {
      "ru": "Загрузи видео-референс движения и фото героев",
      "en": "Upload a motion reference video and subject photo"
    },
    "title": {
      "ru": "Перенос движения: танец с камерами",
      "en": "Motion transfer: girls dancing with cameras"
    },
    "lead": {
      "ru": "Короткий энергичный перенос хореографии и ритма",
      "en": "Energetic short dance motion transfer with cameras"
    },
    "prompt": {
      "ru": "Энергичный перенос движения: девушки в стильных образах синхронно танцуют с винтажными камерами в руках, точно повторяя ритм и движения из референс-видео, живая съёмка, яркий клубный свет, без дыма и сигарет.",
      "en": "No smoking me , and dancing girls holds cameras."
    }
  },
  {
    "id": "fur-wind-micro-motion",
    "icon": "film",
    "tone": "dark",
    "aspect": "16:9",
    "duration": 5,
    "videoUrl": "/templates/video/53-fur-wind-micro-motion.mp4",
    "posterUrl": "/templates/video/53-fur-wind-micro-motion.webp",
    "model": "happywan",
    "category": "pro-prompts",
    "inputSlots": [
      "firstFrame"
    ],
    "inputHint": {
      "ru": "Загрузи портретное фото как первый кадр",
      "en": "Upload a portrait photo as the first frame"
    },
    "title": {
      "ru": "Микро-движение: мех и ветер в волосах",
      "en": "Subtle micro-motion: fur & wind in hair"
    },
    "lead": {
      "ru": "Деликатное оживление фото без искажения лица",
      "en": "Clean subtle image-to-video without distorting face"
    },
    "prompt": {
      "ru": "Абсолютно статичная камера, свет и композиция остаются неизменными. Девушка медленно и мягко проводит ладонью по меху, ворсинки деликатно колышутся, лёгкий ветер едва заметно шевелит пряди волос. Максимально естественное микро-движение без искажения черт лица.",
      "en": "camera is standing. women is slowly moving her hand on the fur. fur is moving a bit. her her slightly moves becuase of the wind. light stays the same"
    }
  },
  {
    "id": "reference-sheet-anime-battle",
    "icon": "mic",
    "tone": "dark",
    "aspect": "4:3",
    "duration": 20,
    "videoUrl": "/templates/video/54-reference-sheet-anime-battle.mp4",
    "posterUrl": "/templates/video/54-reference-sheet-anime-battle.webp",
    "model": "seedance-2-6",
    "category": "pro-prompts",
    "inputSlots": [
      "firstFrame"
    ],
    "inputHint": {
      "ru": "Загрузи лист с персонажами (reference sheet) в первый кадр",
      "en": "Upload a character reference sheet as the first frame"
    },
    "sound": true,
    "title": {
      "ru": "Битва из 13 склеек по референс-листу",
      "en": "13-cut anime battle from reference sheet"
    },
    "lead": {
      "ru": "Техника «референс-лист в первом кадре» для стабильных героев",
      "en": "First-frame character sheet technique for multi-cut consistency"
    },
    "prompt": {
      "ru": "Техника «референс-лист в первом кадре»: используй внешность и костюмы героев с загруженного листа для серии из 13 стремительных аниме-склеек боя. Без фоновой музыки - только живые голоса, дыхание, шаги, свист воздуха и звуки столкновений. Максимальная сохранность дизайна персонажей в каждом ракурсе.",
      "en": "SOUND. No music of any kind: no score, instruments, drums, singing or drones, first frame to last. Only voices, breathing and sound effects. Wet echo inside, cracking stone outside; silence falls in the last shot. REFERENCE SHEET. The first frame is not part of the film: it is a reference sheet. Top left row: KRONOS, front, side, back, face. Second left row: the WOMAN, front, side, back, face. Bottom left: her ember. Right: the black valley. The sheet is silent: no voice is heard until the film has started. Hold it for an instant, then hard cut to the film, full frame; never show the sheet or its panels again. 30-second hand-drawn anime film, dark mythic battle: a mountain-sized giant swallows a woman; she bursts out of his belly with a burning ember and brings him to his knees. CHARACTERS. KRONOS (top row): colossal gaunt old man, long grey beard, bulging frightened eyes, black loincloth; hoarse roar. WOMAN (second row): white chin-length hair, grey skin, torn dark tunic, barefoot, ember in blackened left hand. Always tiny beside him, below his ankle. Damage stays once done. No blood. Nobody else anywhere. EDITING. 13 shots, hard cuts only, continuity editing: each cut picks up the last move from a new angle. No jump cuts, repeats, fades or black frames. Night before dawn in shots 1-11; the sun rises only in shots 12 and 13. LOOK. Hand-drawn 2D anime, with the character designs of the sheet: thin uneven dark ink line, matte flat fills, two hard shadow steps, huge solid bl..."
    }
  }
];
