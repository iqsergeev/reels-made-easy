import { type MouseEvent, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  BarChart3,
  Bot,
  Calendar,
  Camera,
  CircleHelp,
  Clapperboard,
  Coins,
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  LayoutTemplate,
  Lightbulb,
  Megaphone,
  Mic,
  Play,
  ScanSearch,
  Scissors,
  Search,
  Send,
  Sparkles,
  TrendingUp,
  Upload,
  UserRound,
  Users,
  VideoOff,
  Link as LinkIcon,
  Shield,
  Flag,
  Share2,
  UserPlus,
  Map,
  Store,
} from "lucide-react";
import type { SlideId } from "@/lib/presentation-content";

/**
 * Иллюстрации слайдов: inline SVG + lucide, без внешних картинок.
 * Все рисуются в поле 400x320 и масштабируются под ширину экрана.
 * Цвет акцента берётся из переменной слайда (--xp-accent).
 */

const LINE = "#2a2a2a";
const CARD = "#141414";
const FG = "#f5f5f5";
const MUTED = "#a3a3a3";
const ACC = "var(--xp-accent)";

function Box({
  x,
  y,
  w,
  h,
  r = 16,
  stroke = LINE,
  fill = CARD,
  className,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  r?: number;
  stroke?: string;
  fill?: string;
  className?: string;
}) {
  return (
    <rect
      x={x}
      y={y}
      width={w}
      height={h}
      rx={r}
      fill={fill}
      stroke={stroke}
      strokeWidth={1.5}
      className={className}
    />
  );
}

function Txt({
  x,
  y,
  children,
  size = 13,
  weight = 600,
  fill = FG,
  anchor = "start",
}: {
  x: number;
  y: number;
  children: ReactNode;
  size?: number;
  weight?: number;
  fill?: string;
  anchor?: "start" | "middle" | "end";
}) {
  return (
    <text
      x={x}
      y={y}
      fontSize={size}
      fontWeight={weight}
      fill={fill}
      textAnchor={anchor}
      style={{ fontFamily: "inherit" }}
    >
      {children}
    </text>
  );
}

/** Строка-«текст»: серая полоска. */
function Bar({
  x,
  y,
  w,
  h = 6,
  fill = "#3a3a3a",
}: {
  x: number;
  y: number;
  w: number;
  h?: number;
  fill?: string;
}) {
  return <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={fill} />;
}

function Phone({
  x,
  y,
  w = 96,
  h = 168,
  children,
  className,
}: {
  x: number;
  y: number;
  w?: number;
  h?: number;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <g className={className}>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={18}
        fill="#0e0e0e"
        stroke="#3a3a3a"
        strokeWidth={2}
      />
      <rect x={x + w / 2 - 12} y={y + 7} width={24} height={4} rx={2} fill="#2a2a2a" />
      {children}
    </g>
  );
}

function Svg({ children, label }: { children: ReactNode; label: string }) {
  return (
    <svg viewBox="0 0 400 320" role="img" aria-label={label} preserveAspectRatio="xMidYMid meet">
      {children}
    </svg>
  );
}

/* 1. Титул: веер из экранов-роликов и орбиты */
function TitleVisual() {
  const phone = (x: number, y: number, rot: number, cls: string, delay: string) => (
    <g transform={`rotate(${rot} ${x + 48} ${y + 84})`}>
      <g className={cls} style={{ animationDelay: delay }}>
        <Phone x={x} y={y}>
          <rect
            x={x + 10}
            y={y + 20}
            width={76}
            height={92}
            rx={10}
            fill={`color-mix(in srgb, ${ACC} 14%, #141414)`}
          />
          <circle cx={x + 48} cy={y + 66} r={14} fill={ACC} />
          <Play x={x + 41} y={y + 59} size={14} fill="#0a0a0a" stroke="#0a0a0a" />
          <Bar x={x + 12} y={y + 124} w={60} />
          <Bar x={x + 12} y={y + 138} w={38} />
        </Phone>
      </g>
    </g>
  );
  return (
    <Svg label="Три экрана с роликами и орбиты вокруг них">
      <circle
        cx={200}
        cy={165}
        r={140}
        fill="none"
        stroke="#2f2f2f"
        strokeWidth={1.5}
        strokeDasharray="6 8"
        className="xp-spin xp-anim"
      />
      <circle cx={200} cy={165} r={100} fill="none" stroke="#262626" strokeWidth={1.5} />
      <g className="xp-spin" style={{ animationDuration: "26s" }}>
        <circle cx={340} cy={165} r={7} fill={ACC} />
        <circle cx={60} cy={165} r={4} fill={MUTED} />
      </g>
      {phone(70, 90, -14, "xp-float2 xp-anim", "0s")}
      {phone(256, 90, 14, "xp-float2 xp-anim", "-1.4s")}
      {phone(152, 62, 0, "xp-float xp-anim", "0s")}
    </Svg>
  );
}

/* 2. Контекст: реклама выключена, контент растёт */
function ContextVisual() {
  const bars = [46, 62, 78, 98, 126, 156, 190];
  return (
    <Svg label="Столбцы растут вверх, рядом перечёркнутая реклама">
      <Box x={20} y={20} w={150} h={64} />
      <Megaphone x={36} y={38} size={26} stroke={MUTED} />
      <Txt x={74} y={46} fill={MUTED} size={14}>
        Реклама
      </Txt>
      <Txt x={74} y={66} fill="#6b6b6b" size={12} weight={500}>
        отключена
      </Txt>
      <line
        x1={30}
        y1={74}
        x2={160}
        y2={30}
        stroke="#ff6b6b"
        strokeWidth={2.5}
        strokeLinecap="round"
      />
      <Box x={20} y={110} w={360} h={190} stroke="#333" />
      {bars.map((h, i) => (
        <rect
          key={i}
          x={42 + i * 46}
          y={280 - h}
          width={28}
          height={h}
          rx={8}
          fill={i === bars.length - 1 ? ACC : `color-mix(in srgb, ${ACC} ${28 + i * 6}%, #1f1f1f)`}
          className="xp-bar xp-anim"
          style={{ ["--i" as string]: i }}
        />
      ))}
      <polyline
        points="56,236 102,214 148,190 194,160 240,142 286,112 332,92"
        fill="none"
        stroke={FG}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="4 7"
      />
      <circle cx={332} cy={92} r={7} fill={FG} className="xp-pulse xp-anim" />
      <TrendingUp x={330} y={20} size={30} stroke={ACC} />
      <Txt x={300} y={42} anchor="end" size={13}>
        Контент
      </Txt>
    </Svg>
  );
}

/* 3. Проблема: камера и человек, которому страшно в кадр */
function ProblemVisual() {
  return (
    <Svg label="Человек перед камерой, вокруг сомнения">
      <circle cx={130} cy={118} r={34} fill="#1d1d1d" stroke="#3a3a3a" strokeWidth={2} />
      <path
        d="M60 270 C60 200 100 172 130 172 C160 172 200 200 200 270 Z"
        fill="#1d1d1d"
        stroke="#3a3a3a"
        strokeWidth={2}
      />
      <path
        d="M118 126 q12 8 24 0"
        fill="none"
        stroke={MUTED}
        strokeWidth={2.5}
        strokeLinecap="round"
      />
      <circle cx={118} cy={110} r={3} fill={MUTED} />
      <circle cx={142} cy={110} r={3} fill={MUTED} />
      <g className="xp-float xp-anim">
        <Box x={206} y={44} w={92} h={48} r={14} />
        <CircleHelp x={222} y={56} size={24} stroke={ACC} />
        <Txt x={254} y={74} size={12}>
          как?
        </Txt>
      </g>
      <g className="xp-float2 xp-anim">
        <Box x={236} y={118} w={130} h={48} r={14} />
        <Lightbulb x={250} y={130} size={24} stroke={ACC} />
        <Txt x={282} y={147} size={12}>
          нет идей
        </Txt>
        <line
          x1={250}
          y1={158}
          x2={274}
          y2={134}
          stroke="#ff6b6b"
          strokeWidth={2.2}
          strokeLinecap="round"
        />
      </g>
      <g className="xp-pulse xp-anim">
        <Box x={236} y={196} w={140} h={92} r={16} fill="#101010" stroke="#444" />
        <Camera x={290} y={208} size={34} stroke={FG} />
        <VideoOff x={300} y={252} size={20} stroke={ACC} />
        <circle cx={348} cy={214} r={5} fill="#ff6b6b" />
      </g>
      <path
        d="M200 232 C214 232 220 238 234 240"
        fill="none"
        stroke="#555"
        strokeWidth={2}
        strokeDasharray="4 6"
        className="xp-dash xp-anim"
      />
    </Svg>
  );
}

/* 4. Подложка: загрузка -> анализ аккаунта -> ролик с хуком */
function BackingVisual() {
  return (
    <Svg label="Подложка загружается, система анализирует аккаунт и подставляет хук">
      <Box x={14} y={28} w={150} h={96} />
      <Upload x={30} y={44} size={26} stroke={ACC} />
      <Txt x={64} y={63} size={13}>
        Подложка
      </Txt>
      <rect x={30} y={86} width={118} height={22} rx={6} fill="#1f1f1f" />
      <rect
        x={30}
        y={86}
        width={78}
        height={22}
        rx={6}
        fill={`color-mix(in srgb, ${ACC} 38%, #1f1f1f)`}
      />
      <Box x={14} y={168} w={150} h={116} />
      <circle cx={44} cy={196} r={13} fill="#262626" />
      <UserRound x={34} y={186} size={20} stroke={MUTED} />
      <Bar x={66} y={188} w={70} />
      <Bar x={66} y={202} w={44} />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <rect
          key={i}
          x={28 + (i % 3) * 44}
          y={226 + Math.floor(i / 3) * 28}
          width={38}
          height={22}
          rx={5}
          fill="#222"
        />
      ))}
      <g className="xp-float2 xp-anim">
        <circle cx={142} cy={248} r={20} fill="none" stroke={ACC} strokeWidth={2.5} />
        <ScanSearch x={130} y={236} size={24} stroke={ACC} />
      </g>
      <path
        d="M164 76 C204 76 204 120 226 130"
        fill="none"
        stroke={ACC}
        strokeWidth={2}
        className="xp-dash xp-anim"
      />
      <path
        d="M164 226 C204 226 204 190 226 170"
        fill="none"
        stroke={ACC}
        strokeWidth={2}
        className="xp-dash xp-anim"
      />
      <Phone x={226} y={36} w={160} h={248} className="xp-float xp-anim">
        <rect
          x={238}
          y={58}
          width={136}
          height={166}
          rx={12}
          fill={`color-mix(in srgb, ${ACC} 12%, #141414)`}
        />
        <rect
          x={244}
          y={140}
          width={124}
          height={44}
          rx={10}
          fill="rgba(10,10,10,0.78)"
          stroke={ACC}
          strokeWidth={1.5}
        />
        <Txt x={306} y={160} anchor="middle" size={11}>
          Хук под направление
        </Txt>
        <rect
          x={262}
          y={168}
          width={88}
          height={5}
          rx={2.5}
          fill={ACC}
          className="xp-type xp-anim"
        />
        <Bar x={246} y={238} w={96} />
        <Bar x={246} y={252} w={64} />
      </Phone>
    </Svg>
  );
}

/* 5. Аватар: говорящий эксперт и эквалайзер */
function AvatarVisual() {
  const eq = [18, 34, 52, 30, 62, 40, 24, 56, 36, 22, 44, 28];
  return (
    <Svg label="Аватар эксперта говорит, внизу звуковые волны">
      <circle
        cx={200}
        cy={132}
        r={104}
        fill="none"
        stroke={ACC}
        strokeOpacity={0.35}
        strokeWidth={1.5}
        className="xp-ping xp-anim"
      />
      <circle
        cx={200}
        cy={132}
        r={104}
        fill="none"
        stroke={ACC}
        strokeOpacity={0.35}
        strokeWidth={1.5}
        className="xp-ping xp-anim"
        style={{ ["--i" as string]: 1 }}
      />
      <circle cx={200} cy={132} r={86} fill="#161616" stroke="#3a3a3a" strokeWidth={2} />
      <circle cx={200} cy={112} r={34} fill="#262626" stroke="#444" strokeWidth={2} />
      <path
        d="M130 200 C134 160 166 148 200 148 C234 148 266 160 270 200"
        fill="#262626"
        stroke="#444"
        strokeWidth={2}
      />
      <circle cx={187} cy={106} r={4} fill={FG} />
      <circle cx={213} cy={106} r={4} fill={FG} />
      <rect x={190} y={122} width={20} height={9} rx={4.5} fill={ACC} className="xp-wave xp-anim" />
      <Box x={20} y={86} w={86} h={52} r={14} />
      <Mic x={32} y={98} size={22} stroke={ACC} />
      <Txt x={62} y={116} size={12}>
        голос
      </Txt>
      <Box x={294} y={72} w={88} h={52} r={14} />
      <FileText x={306} y={84} size={22} stroke={ACC} />
      <Txt x={336} y={102} size={12}>
        текст
      </Txt>
      <Box x={294} y={142} w={88} h={52} r={14} />
      <Bot x={306} y={154} size={22} stroke={ACC} />
      <Txt x={336} y={172} size={12}>
        аватар
      </Txt>
      {eq.map((h, i) => (
        <rect
          key={i}
          x={74 + i * 21}
          y={296 - h}
          width={11}
          height={h}
          rx={5.5}
          fill={i % 3 === 0 ? ACC : `color-mix(in srgb, ${ACC} 45%, #1f1f1f)`}
          className="xp-wave xp-anim"
          style={{ ["--i" as string]: i }}
        />
      ))}
    </Svg>
  );
}

/* 6. Нарезка: длинная лента режется на короткие вертикальные ролики */
function CutsVisual() {
  const clips = [0, 1, 2, 3, 4];
  return (
    <Svg label="Длинное видео режется на короткие ролики для Shorts, YouTube и TikTok">
      <Box x={14} y={26} w={372} h={56} r={14} />
      <Clapperboard x={26} y={42} size={24} stroke={ACC} />
      {clips.map((i) => (
        <rect
          key={i}
          x={64 + i * 64}
          y={38}
          width={56}
          height={32}
          rx={8}
          fill={`color-mix(in srgb, ${ACC} ${18 + i * 7}%, #1f1f1f)`}
        />
      ))}
      {clips.slice(1).map((i) => (
        <line
          key={i}
          x1={60 + i * 64}
          y1={28}
          x2={60 + i * 64}
          y2={96}
          stroke={FG}
          strokeWidth={2}
          strokeDasharray="3 4"
        />
      ))}
      <g className="xp-float xp-anim">
        <Scissors x={176} y={90} size={26} stroke={FG} />
      </g>
      {clips.map((i) => (
        <g
          key={i}
          className="xp-slice xp-anim"
          style={{ ["--i" as string]: i, ["--dy" as string]: i % 2 ? "-16px" : "-6px" }}
        >
          <rect
            x={26 + i * 72}
            y={146}
            width={56}
            height={98}
            rx={12}
            fill="#101010"
            stroke="#3a3a3a"
            strokeWidth={2}
          />
          <rect
            x={32 + i * 72}
            y={154}
            width={44}
            height={60}
            rx={8}
            fill={`color-mix(in srgb, ${ACC} ${16 + i * 8}%, #181818)`}
          />
          <Play x={46 + i * 72} y={174} size={16} fill={FG} stroke={FG} />
          <Bar x={32 + i * 72} y={224} w={32} h={5} />
        </g>
      ))}
      {["Shorts", "YouTube", "TikTok"].map((name, i) => (
        <g key={name}>
          <rect
            x={30 + i * 118}
            y={266}
            width={104}
            height={32}
            rx={16}
            fill="#1a1a1a"
            stroke={ACC}
            strokeOpacity={0.7}
            strokeWidth={1.5}
          />
          <Coins x={42 + i * 118} y={274} size={16} stroke={ACC} />
          <Txt x={64 + i * 118} y={287} size={12.5}>
            {name}
          </Txt>
        </g>
      ))}
    </Svg>
  );
}

/* 7. Тренды: замкнутый конвейер из четырёх шагов */
function TrendsVisual() {
  const node = (cx: number, cy: number, label: string, icon: ReactNode) => (
    <g>
      <Box x={cx - 50} y={cy - 32} w={100} h={64} r={16} stroke="#3a3a3a" />
      {icon}
      <Txt x={cx} y={cy + 24} anchor="middle" size={12}>
        {label}
      </Txt>
    </g>
  );
  return (
    <Svg label="Замкнутый цикл: анализ, монтаж, вёрстка, перезалив">
      <circle
        cx={200}
        cy={160}
        r={104}
        fill="none"
        stroke={ACC}
        strokeOpacity={0.6}
        strokeWidth={2}
        className="xp-dash xp-anim"
      />
      <circle
        cx={200}
        cy={160}
        r={44}
        fill="#161616"
        stroke="#3a3a3a"
        strokeWidth={2}
        className="xp-pulse xp-anim"
      />
      <TrendingUp x={182} y={142} size={36} stroke={ACC} />
      <g className="xp-spin xp-anim" style={{ animationDuration: "9s" }}>
        <circle cx={200} cy={160} r={104} fill="none" />
        <circle cx={200} cy={56} r={6} fill={FG} />
      </g>
      {node(200, 52, "Анализ", <Search x={188} y={32} size={22} stroke={ACC} />)}
      {node(316, 160, "Монтаж", <Film x={304} y={140} size={22} stroke={ACC} />)}
      {node(200, 268, "Вёрстка", <LayoutTemplate x={188} y={248} size={22} stroke={ACC} />)}
      {node(84, 160, "Перезалив", <Upload x={72} y={140} size={22} stroke={ACC} />)}
    </Svg>
  );
}

/* 8. Кодовые слова: комментарий -> директ со ссылкой -> статистика */
function CodewordsVisual() {
  return (
    <Svg label="Комментарий с кодовым словом, ответ в директ со ссылкой и статистика">
      <Box x={14} y={16} w={236} h={72} />
      <circle cx={42} cy={44} r={14} fill="#262626" />
      <UserRound x={32} y={34} size={20} stroke={MUTED} />
      <Bar x={64} y={34} w={70} />
      <rect
        x={64}
        y={50}
        width={96}
        height={26}
        rx={13}
        fill={`color-mix(in srgb, ${ACC} 25%, #1c1c1c)`}
        stroke={ACC}
        strokeWidth={1.5}
      />
      <Txt x={112} y={68} anchor="middle" size={13}>
        ХОЧУ
      </Txt>
      <g className="xp-ping xp-anim" style={{ ["--i" as string]: 0 }}>
        <circle cx={200} cy={52} r={8} fill="none" stroke={ACC} strokeWidth={2} />
      </g>
      <path
        d="M130 92 C130 112 170 108 190 124"
        fill="none"
        stroke={ACC}
        strokeWidth={2}
        className="xp-dash xp-anim"
      />
      <g className="xp-float xp-anim">
        <Box x={150} y={120} w={236} h={88} r={18} stroke={ACC} />
        <Send x={166} y={134} size={20} stroke={ACC} />
        <Txt x={194} y={150} size={12} fill={MUTED}>
          личные сообщения
        </Txt>
        <rect x={166} y={162} width={204} height={34} rx={10} fill="#1e1e1e" />
        <LinkIcon x={176} y={170} size={18} stroke={FG} />
        <Txt x={202} y={184} size={12.5}>
          Ссылка на продукт
        </Txt>
      </g>
      <Box x={14} y={230} w={372} h={74} />
      {[24, 40, 30, 52, 44, 60].map((h, i) => (
        <rect
          key={i}
          x={34 + i * 28}
          y={290 - h}
          width={16}
          height={h}
          rx={5}
          fill={i === 5 ? ACC : "#333"}
          className="xp-bar xp-anim"
          style={{ ["--i" as string]: i }}
        />
      ))}
      <Txt x={214} y={256} size={12}>
        Аналитика и контакты
      </Txt>
      <Users x={214} y={266} size={18} stroke={ACC} />
      <Bar x={238} y={272} w={110} />
    </Svg>
  );
}

/* 9. Разбор профиля: бриф слева, хуки и сценарии справа */
function WeeklyVisual() {
  const hooks = ["Заголовок", "Хук", "Сценарий"];
  return (
    <Svg label="Бриф профиля превращается в хуки, заголовки и сценарии">
      <Box x={14} y={22} w={200} h={276} />
      <circle cx={50} cy={64} r={22} fill="#262626" />
      <UserRound x={38} y={52} size={24} stroke={ACC} />
      <Bar x={80} y={52} w={110} />
      <Bar x={80} y={68} w={72} />
      <Txt x={28} y={118} size={11} fill={MUTED} weight={500}>
        продукт
      </Txt>
      <Bar x={28} y={126} w={160} fill={ACC} />
      <Txt x={28} y={162} size={11} fill={MUTED} weight={500}>
        аудитория
      </Txt>
      <Bar x={28} y={170} w={132} />
      <Txt x={28} y={206} size={11} fill={MUTED} weight={500}>
        заметки от профиля
      </Txt>
      <Bar x={28} y={214} w={148} />
      <Bar x={28} y={228} w={96} />
      <FileText x={166} y={248} size={22} stroke={ACC} />
      <path
        d="M214 160 C236 160 244 160 258 160"
        fill="none"
        stroke={ACC}
        strokeWidth={2}
        className="xp-dash xp-anim"
      />
      {hooks.map((label, i) => (
        <g key={label} className="xp-float xp-anim" style={{ ["--i" as string]: i }}>
          <Box x={258} y={36 + i * 86} w={128} h={70} r={16} stroke={i === 0 ? ACC : LINE} />
          <Lightbulb x={270} y={50 + i * 86} size={18} stroke={ACC} />
          <Txt x={294} y={64 + i * 86} size={11}>
            {label}
          </Txt>
          <Bar x={270} y={78 + i * 86} w={96} />
        </g>
      ))}
    </Svg>
  );
}

/* 10. Нейросети: запрос, фото и описание сходятся в видеокадр */
function NeuralVisual() {
  return (
    <Svg label="Запрос, фото и описание превращаются в видео">
      <Box x={14} y={22} w={122} h={74} />
      <Bar x={26} y={38} w={86} />
      <Bar x={26} y={52} w={62} />
      <rect x={26} y={68} width={4} height={14} rx={2} fill={ACC} className="xp-type xp-anim" />
      <Txt x={36} y={80} size={11} fill={MUTED} weight={500}>
        запрос
      </Txt>
      <Box x={14} y={123} w={122} h={74} />
      <ImageIcon x={26} y={136} size={30} stroke={ACC} />
      <Txt x={64} y={158} size={12}>
        фото
      </Txt>
      <rect x={26} y={172} width={98} height={14} rx={7} fill="#222" />
      <Box x={14} y={224} w={122} h={74} />
      <FileText x={26} y={238} size={26} stroke={ACC} />
      <Txt x={58} y={256} size={12}>
        описание
      </Txt>
      <Bar x={26} y={274} w={90} />
      <path
        d="M136 59 C190 59 190 150 232 156"
        fill="none"
        stroke={ACC}
        strokeWidth={2}
        className="xp-dash xp-anim"
      />
      <path
        d="M136 160 C180 160 200 160 232 160"
        fill="none"
        stroke={ACC}
        strokeWidth={2}
        className="xp-dash xp-anim"
      />
      <path
        d="M136 261 C190 261 190 170 232 164"
        fill="none"
        stroke={ACC}
        strokeWidth={2}
        className="xp-dash xp-anim"
      />
      <g className="xp-float xp-anim">
        <rect
          x={232}
          y={52}
          width={154}
          height={216}
          rx={22}
          fill="#0e0e0e"
          stroke="#3a3a3a"
          strokeWidth={2}
        />
        <rect
          x={244}
          y={66}
          width={130}
          height={150}
          rx={14}
          fill={`color-mix(in srgb, ${ACC} 14%, #141414)`}
        />
        <circle cx={309} cy={141} r={26} fill={ACC} />
        <Play x={298} y={130} size={22} fill="#0a0a0a" stroke="#0a0a0a" />
        <Bar x={246} y={232} w={90} />
        <Bar x={246} y={246} w={56} />
        <Sparkles x={348} y={46} size={30} stroke={FG} className="xp-pulse xp-anim" />
        <Sparkles x={226} y={236} size={20} stroke={ACC} className="xp-pulse xp-anim" />
      </g>
    </Svg>
  );
}

/* 11. Jarvis: микрофон, волна голоса и команда агентов */
function JarvisVisual() {
  const nodes = [
    { x: 86, y: 54 },
    { x: 300, y: 54 },
    { x: 42, y: 168 },
    { x: 344, y: 168 },
    { x: 108, y: 250 },
    { x: 278, y: 250 },
  ];
  const wave = [18, 36, 24, 52, 28, 44, 20];
  return (
    <Svg label="Микрофон в центре, волна голоса и команда агентов вокруг">
      <circle
        cx={200}
        cy={150}
        r={118}
        fill="none"
        stroke="#2f2f2f"
        strokeWidth={1.5}
        strokeDasharray="6 8"
        className="xp-spin xp-anim"
      />
      {nodes.map((n, i) => (
        <g key={i} className="xp-pulse xp-anim" style={{ ["--i" as string]: i }}>
          <circle cx={n.x} cy={n.y} r={22} fill="#141414" stroke={ACC} strokeWidth={1.5} />
          <Bot x={n.x - 11} y={n.y - 11} size={22} stroke={ACC} />
        </g>
      ))}
      <g className="xp-float xp-anim">
        <circle cx={200} cy={150} r={44} fill="#141414" stroke={ACC} strokeWidth={2} />
        <Mic x={182} y={132} size={36} stroke={ACC} />
        <g className="xp-ping xp-anim">
          <circle cx={200} cy={150} r={54} fill="none" stroke={ACC} strokeWidth={1.5} />
        </g>
      </g>
      {wave.map((h, i) => (
        <rect
          key={i}
          x={116 + i * 24}
          y={300 - h}
          width={12}
          height={h}
          rx={4}
          fill={i === 3 ? ACC : "#333"}
          className="xp-bar xp-anim"
          style={{ ["--i" as string]: i }}
        />
      ))}
    </Svg>
  );
}

/* 12. Статистика: карточки метрик и воронка */
function StatsVisual() {
  const cards = [
    { y: 20, label: "просмотры", w: 150 },
    { y: 108, label: "комментарии", w: 110 },
    { y: 196, label: "кодовые слова", w: 128 },
  ];
  const funnel = [
    { label: "посмотрели", w: 150 },
    { label: "досмотрели", w: 118 },
    { label: "написали слово", w: 86 },
    { label: "открыли ссылку", w: 64 },
  ];
  return (
    <Svg label="Карточки просмотров, комментариев и кодовых слов рядом с воронкой">
      {cards.map((c, i) => (
        <g key={c.label} className="xp-float xp-anim" style={{ ["--i" as string]: i }}>
          <Box x={14} y={c.y} w={196} h={76} stroke={i === 0 ? ACC : LINE} />
          <BarChart3 x={28} y={c.y + 14} size={18} stroke={ACC} />
          <Txt x={54} y={c.y + 28} size={12} fill={MUTED} weight={500}>
            {c.label}
          </Txt>
          <Bar x={28} y={c.y + 46} w={c.w} h={8} fill={ACC} />
        </g>
      ))}
      <path
        d="M210 150 C230 150 236 150 248 150"
        fill="none"
        stroke={ACC}
        strokeWidth={2}
        className="xp-dash xp-anim"
      />
      {funnel.map((f, i) => (
        <g key={f.label} className="xp-bar xp-anim" style={{ ["--i" as string]: i }}>
          <rect
            x={248 + i * 6}
            y={28 + i * 68}
            width={138 - i * 10}
            height={52}
            rx={14}
            fill="#141414"
            stroke={i === 0 ? ACC : LINE}
            strokeWidth={1.5}
          />
          <Txt x={264 + i * 6} y={58 + i * 68} size={11}>
            {f.label}
          </Txt>
        </g>
      ))}
    </Svg>
  );
}

/* 13. Выкладка: календарь слотов и публикация в соцсети */
function PublishVisual() {
  const days = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
  return (
    <Svg label="Календарь выходов и телефоны публикации в соцсети">
      <Box x={14} y={20} w={230} h={280} />
      <Calendar x={28} y={34} size={22} stroke={ACC} />
      <Txt x={58} y={50} size={13}>
        медиаплан
      </Txt>
      {days.map((d, i) => (
        <g key={d}>
          <Txt x={36 + i * 30} y={86} anchor="middle" size={11} fill={MUTED} weight={500}>
            {d}
          </Txt>
          <rect
            x={24 + i * 30}
            y={98}
            width={24}
            height={24}
            rx={7}
            fill={i === 2 || i === 4 ? ACC : "#2a2a2a"}
            className="xp-bar xp-anim"
            style={{ ["--i" as string]: i }}
          />
        </g>
      ))}
      <Bar x={28} y={140} w={196} />
      <Bar x={28} y={156} w={140} />
      <rect
        x={28}
        y={178}
        width={196}
        height={44}
        rx={12}
        fill={`color-mix(in srgb, ${ACC} 16%, #141414)`}
        stroke={ACC}
        strokeWidth={1.5}
      />
      <Txt x={44} y={206} size={13}>
        автопилот публикации
      </Txt>
      <rect
        x={28}
        y={234}
        width={196}
        height={44}
        rx={12}
        fill="#1a1a1a"
        stroke="#3a3a3a"
        strokeWidth={1.5}
      />
      <Txt x={44} y={262} size={13} fill={MUTED}>
        выбрать день и время
      </Txt>
      <path
        d="M244 150 C260 150 268 150 278 150"
        fill="none"
        stroke={ACC}
        strokeWidth={2}
        className="xp-dash xp-anim"
      />
      <Phone x={286} y={70} w={100} h={176} className="xp-float xp-anim">
        <rect
          x={296}
          y={92}
          width={80}
          height={90}
          rx={10}
          fill={`color-mix(in srgb, ${ACC} 14%, #141414)`}
        />
        <Send x={318} y={124} size={28} stroke={ACC} />
        <Bar x={302} y={196} w={64} />
        <Bar x={302} y={210} w={40} />
      </Phone>
      <Txt x={336} y={268} anchor="middle" size={11} fill={MUTED} weight={500}>
        в соцсети
      </Txt>
    </Svg>
  );
}

/* 14. Цель: земной шар, орбита клиентов и цена.
   Плашка - настоящая ссылка на /login, как «Войти» на главной: если сессия уже есть,
   форма входа сама отправит в кабинет. Переход по click: после свайпа/прокрутки
   браузер click не шлёт, поэтому жест листания слайдов на вход не уводит. */
function GoalVisual() {
  const navigate = useNavigate();

  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    void navigate({ to: "/login" });
  };

  return (
    <svg viewBox="0 0 400 320" preserveAspectRatio="xMidYMid meet">
      <g aria-hidden="true">
        <circle
          cx={200}
          cy={146}
          r={118}
          fill="none"
          stroke="#2f2f2f"
          strokeWidth={1.5}
          strokeDasharray="6 8"
          className="xp-spin xp-anim"
        />
        <circle cx={200} cy={146} r={86} fill="#121212" stroke="#3a3a3a" strokeWidth={2} />
        <ellipse cx={200} cy={146} rx={86} ry={32} fill="none" stroke="#2c2c2c" strokeWidth={1.5} />
        <ellipse cx={200} cy={146} rx={34} ry={86} fill="none" stroke="#2c2c2c" strokeWidth={1.5} />
        <line x1={114} y1={146} x2={286} y2={146} stroke="#2c2c2c" strokeWidth={1.5} />
        <Globe x={176} y={122} size={48} stroke={ACC} />
        <g className="xp-spin xp-anim" style={{ animationDuration: "20s" }}>
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const a = (i / 6) * Math.PI * 2;
            const cx = Math.round((200 + Math.cos(a) * 118) * 100) / 100;
            const cy = Math.round((146 + Math.sin(a) * 118) * 100) / 100;
            return (
              <g key={i}>
                <circle cx={cx} cy={cy} r={13} fill="#1a1a1a" stroke={ACC} strokeWidth={1.5} />
                <circle cx={cx} cy={cy} r={4} fill={ACC} />
              </g>
            );
          })}
        </g>
      </g>
      <g className="xp-float xp-anim">
        <a
          href="/login"
          className="xp-sub-pill"
          data-testid="goal-sub-pill"
          aria-label="Подписка от $20 - перейти ко входу"
          onClick={onClick}
        >
          <rect x={92} y={266} width={216} height={44} rx={22} fill={ACC} />
          <Coins x={110} y={278} size={20} stroke="#0a0a0a" />
          <Txt x={140} y={294} size={17} fill="#0a0a0a" weight={700}>
            подписка от $20
          </Txt>
        </a>
      </g>
    </svg>
  );
}

/* Дорожная карта: четыре пункта в планах, не выданные за готовое */
function RoadmapVisual() {
  const items: [number, number, string, ReactNode][] = [
    [20, 28, "уникализация", <Upload x={34} y={42} size={22} stroke={ACC} />],
    [210, 28, "защита от ИИ", <Shield x={224} y={42} size={22} stroke={ACC} />],
    [20, 170, "персонажи", <UserRound x={34} y={184} size={22} stroke={ACC} />],
    [210, 170, "новые площадки", <Share2 x={224} y={184} size={22} stroke={ACC} />],
  ];
  return (
    <Svg label="Четыре блока дорожной карты: уникализация, защита от ИИ, персонажи, новые площадки">
      {items.map(([x, y, label, icon], i) => (
        <g key={label} className="xp-float xp-anim" style={{ ["--i" as string]: i }}>
          <Box x={x} y={y} w={170} h={118} r={18} />
          {icon}
          <Txt x={x + 18} y={y + 92} size={13}>
            {label}
          </Txt>
          <rect
            x={x + 18}
            y={y + 100}
            width={54}
            height={6}
            rx={3}
            fill="none"
            stroke={ACC}
            strokeDasharray="3 3"
          />
        </g>
      ))}
    </Svg>
  );
}

/* Монетизация: подписка, реклама, метраж */
function MonetizationVisual() {
  return (
    <Svg label="Три источника: подписка, реклама и оплата за метраж видео">
      <g className="xp-float xp-anim">
        <Box x={20} y={36} w={360} h={72} r={18} />
        <Coins x={40} y={54} size={32} stroke={ACC} />
        <Txt x={88} y={80} size={18}>
          подписка
        </Txt>
      </g>
      <g className="xp-float2 xp-anim">
        <Box x={20} y={128} w={170} h={150} r={18} />
        <Megaphone x={40} y={150} size={28} stroke={ACC} />
        <Txt x={40} y={210} size={14}>
          реклама
        </Txt>
        <Bar x={40} y={228} w={110} />
      </g>
      <g className="xp-float xp-anim" style={{ animationDelay: "-0.8s" }}>
        <Box x={210} y={128} w={170} h={150} r={18} />
        <Film x={230} y={150} size={28} stroke={ACC} />
        <Txt x={230} y={210} size={14}>
          метраж
        </Txt>
        <Bar x={230} y={228} w={90} />
        <Bar x={230} y={244} w={60} />
      </g>
    </Svg>
  );
}

/* Ёмкость рынка: мир и РФ, пометка «оценка» */
function MarketVisual() {
  return (
    <Svg label="Оценка ёмкости: мир и Россия, пометка что цифры приблизительные">
      <Box x={20} y={24} w={170} h={200} r={18} />
      <Globe x={36} y={40} size={28} stroke={ACC} />
      <Txt x={74} y={60} size={14}>
        мир
      </Txt>
      <Txt x={36} y={108} size={22}>
        3 млрд
      </Txt>
      <Txt x={36} y={132} size={12} fill={MUTED} weight={500}>
        пользователей
      </Txt>
      <Txt x={36} y={168} size={18}>
        250 млн
      </Txt>
      <Txt x={36} y={190} size={12} fill={MUTED} weight={500}>
        бизнес-аккаунтов
      </Txt>
      <Box x={210} y={24} w={170} h={200} r={18} />
      <Map x={226} y={40} size={28} stroke={ACC} />
      <Txt x={264} y={60} size={14}>
        РФ
      </Txt>
      <Txt x={226} y={108} size={22}>
        32,5 млн
      </Txt>
      <Txt x={226} y={132} size={12} fill={MUTED} weight={500}>
        активных
      </Txt>
      <Txt x={226} y={168} size={18}>
        1,2 млн
      </Txt>
      <Txt x={226} y={190} size={12} fill={MUTED} weight={500}>
        бизнес-аккаунтов
      </Txt>
    </Svg>
  );
}

/* Конкуренты и преимущество: три столпа и наш полный цикл */
function CompetitorsVisual() {
  const names = ["CapCut", "Opus Clip", "SMMplanner"];
  return (
    <Svg label="Три успешных игрока и полный цикл xReels как преимущество">
      {names.map((name, i) => (
        <g key={name}>
          <Box x={14 + i * 126} y={20} w={114} h={70} r={14} />
          <Store x={26 + i * 126} y={36} size={18} stroke={ACC} />
          <Txt x={50 + i * 126} y={52} size={11}>
            {name}
          </Txt>
        </g>
      ))}
      <path
        d="M200 96 C200 120 200 128 200 148"
        fill="none"
        stroke={ACC}
        strokeWidth={2}
        className="xp-dash xp-anim"
      />
      <Box x={70} y={150} w={260} h={96} r={18} stroke={ACC} />
      <Flag x={90} y={168} size={22} stroke={ACC} />
      <Txt x={120} y={186} size={14}>
        xReels - полный цикл
      </Txt>
      <Bar x={90} y={208} w={200} />
    </Svg>
  );
}

/* Каналы продвижения: амбассадоры, приглашения, канал, гайды */
function ChannelsVisual() {
  const items: [number, number, string, ReactNode][] = [
    [20, 28, "амбассадоры", <UserPlus x={36} y={44} size={22} stroke={ACC} />],
    [210, 28, "приглашения", <Users x={226} y={44} size={22} stroke={ACC} />],
    [20, 170, "@x_reels", <Send x={36} y={186} size={22} stroke={ACC} />],
    [210, 170, "гайды на сайте", <FileText x={226} y={186} size={22} stroke={ACC} />],
  ];
  return (
    <Svg label="Четыре канала: амбассадоры, приглашения, канал и гайды">
      {items.map(([x, y, label, icon], i) => (
        <g key={label} className="xp-float xp-anim" style={{ ["--i" as string]: i }}>
          <Box x={x} y={y} w={170} h={118} r={18} />
          {icon}
          <Txt x={x + 18} y={y + 92} size={14}>
            {label}
          </Txt>
        </g>
      ))}
    </Svg>
  );
}


function UniquenessVisual() {
  const steps: [number, number, string, ReactNode][] = [
    [16, 28, "Распаковка", <UserRound x={32} y={44} size={20} stroke={ACC} />],
    [210, 28, "Цех", <Clapperboard x={226} y={44} size={20} stroke={ACC} />],
    [16, 176, "OKI", <Bot x={32} y={192} size={20} stroke={ACC} />],
    [210, 176, "Автопилот", <Calendar x={226} y={192} size={20} stroke={ACC} />],
  ];
  return (
    <Svg label="Цикл: распаковка, цех, автопилот и OKI">
      <line x1="186" y1="80" x2="214" y2="80" stroke={ACC} strokeWidth={1.5} />
      <line x1="294" y1="138" x2="294" y2="176" stroke={ACC} strokeWidth={1.5} />
      <line x1="214" y1="228" x2="186" y2="228" stroke={ACC} strokeWidth={1.5} />
      <line x1="106" y1="176" x2="106" y2="138" stroke={ACC} strokeWidth={1.5} />
      {steps.map(([x, y, label, icon], i) => (
        <g key={label} className="xp-float xp-anim" style={{ ["--i" as string]: i }}>
          <Box x={x} y={y} w={174} h={116} r={18} />
          {icon}
          <Txt x={x + 18} y={y + 90} size={15}>
            {label}
          </Txt>
        </g>
      ))}
    </Svg>
  );
}

function OkiVisual() {
  return (
    <Svg label="xReels производит, OKI ведёт">
      <g className="xp-float xp-anim" style={{ ["--i" as string]: 0 }}>
        <Box x={16} y={36} w={168} h={248} r={20} />
        <Txt x={100} y={68} size={15} anchor="middle">
          xReels
        </Txt>
        <Txt x={100} y={92} size={11} weight={500} fill={MUTED} anchor="middle">
          производство
        </Txt>
        {[
          [112, "Цех"],
          [148, "Библиотека"],
          [184, "Медиаплан"],
          [220, "Автопилот"],
          [256, "Статистика"],
        ].map(([y, label]) => (
          <g key={String(label)}>
            <Box x={32} y={Number(y) - 16} w={136} h={30} r={8} fill="#1a1a1a" />
            <Txt x={100} y={Number(y) + 4} size={11} weight={500} anchor="middle">
              {label}
            </Txt>
          </g>
        ))}
      </g>
      <line x1="184" y1="160" x2="216" y2="160" stroke={ACC} strokeWidth={1.5} />
      <g className="xp-float xp-anim" style={{ ["--i" as string]: 1 }}>
        <Box x={216} y={36} w={168} h={248} r={20} />
        <Bot x={276} y={52} size={22} stroke={ACC} />
        <Txt x={300} y={68} size={15} anchor="middle">
          OKI
        </Txt>
        <Txt x={300} y={92} size={11} weight={500} fill={MUTED} anchor="middle">
          общение
        </Txt>
        {[
          [112, "Чат"],
          [148, "Распаковка"],
          [184, "Обратная связь"],
          [220, "Мягкие продажи"],
          [256, "Голос в планах"],
        ].map(([y, label]) => (
          <g key={String(label)}>
            <Box x={232} y={Number(y) - 16} w={136} h={30} r={8} fill="#1a1a1a" />
            <Txt x={300} y={Number(y) + 4} size={11} weight={500} anchor="middle">
              {label}
            </Txt>
          </g>
        ))}
      </g>
    </Svg>
  );
}

function ModulesVisual() {
  const cards: [number, number, number, string, string][] = [
    [16, 16, 368, "Zernio", "2 аккаунта бесплатно"],
    [16, 114, 176, "ChatGPT", "тексты на своём ключе"],
    [208, 114, 176, "Claude", "второй движок текстов"],
    [16, 214, 176, "ElevenLabs", "озвучка и клон голоса"],
    [208, 214, 176, "HeyGen", "говорящий аватар"],
  ];
  return (
    <Svg label="Пять модулей: Zernio, ChatGPT, Claude, ElevenLabs и HeyGen">
      {cards.map(([x, y, w, title, detail], i) => (
        <g key={title} className="xp-float xp-anim" style={{ ["--i" as string]: i }}>
          <Box x={x} y={y} w={w} h={88} r={16} />
          <Txt x={x + 16} y={y + 36} size={15}>
            {title}
          </Txt>
          <Txt x={x + 16} y={y + 62} size={12} weight={500} fill={MUTED}>
            {detail}
          </Txt>
        </g>
      ))}
    </Svg>
  );
}

export const SLIDE_VISUALS: Record<SlideId, () => ReactNode> = {
  title: TitleVisual,
  context: ContextVisual,
  problem: ProblemVisual,
  uniqueness: UniquenessVisual,
  backing: BackingVisual,
  avatar: AvatarVisual,
  cuts: CutsVisual,
  trends: TrendsVisual,
  codewords: CodewordsVisual,
  weekly: WeeklyVisual,
  oki: OkiVisual,
  jarvis: JarvisVisual,
  stats: StatsVisual,
  publish: PublishVisual,
  neural: NeuralVisual,
  roadmap: RoadmapVisual,
  monetization: MonetizationVisual,
  modules: ModulesVisual,
  market: MarketVisual,
  competitors: CompetitorsVisual,
  channels: ChannelsVisual,
  goal: GoalVisual,
  consult: function ConsultVisual() {
    return null;
  },
};
