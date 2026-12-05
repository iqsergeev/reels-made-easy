import { useEffect, useState, type ReactNode } from "react";

/**
 * Держит экран смонтированным после первого показа и просто прячет его, когда он не нужен.
 * Так состояние экрана (загруженные заготовки, отметки, идущая сборка и загрузки) не теряется
 * при переходах по кабинету и внутри «Цеха», а фоновая работа не обрывается размонтированием.
 * `allowed` - экран вообще можно держать (кабинет загружен и открыт); false сбрасывает всё.
 */
export function KeepMounted({
  on,
  allowed = true,
  testId,
  children,
}: {
  on: boolean;
  allowed?: boolean;
  testId?: string;
  children: ReactNode;
}) {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (on) setSeen(true);
  }, [on]);
  useEffect(() => {
    if (!allowed) setSeen(false);
  }, [allowed]);
  if (!on && !(seen && allowed)) return null;
  return (
    <div hidden={!on} data-testid={testId}>
      {children}
    </div>
  );
}
