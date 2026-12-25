import { describe, expect, it } from "vitest";
import { storageSafeFileName } from "@/lib/chat-attachment-parse";
import { audioRefStoragePath, sanitizeAudioSlug } from "@/lib/audio-refs";

/** Правило ключей хранилища: только латиница, цифры, "/", "-", ".", "_". Кириллица даёт 400 InvalidKey. */
const STORAGE_KEY = /^(\w|\/|!|-|\.|\*|'|\(|\)| |&|\$|@|=|;|:|\+|,|\?)*$/;

describe("имя файла референса в ключе хранилища", () => {
  it("транслитерирует кириллицу из имени файла с компьютера", () => {
    expect(storageSafeFileName("Аврора_в_бордовом_кресле.png")).toBe("Avrora_v_bordovom_kresle.png");
  });

  it("оставляет обычные латинские имена и расширения как есть", () => {
    expect(storageSafeFileName("IMG_6400.png")).toBe("IMG_6400.png");
    expect(storageSafeFileName("photo.JPEG")).toBe("photo.jpeg");
    expect(storageSafeFileName("ref image.webp")).toBe("ref_image.webp");
  });

  it("даёт допустимый ключ для любых имён и сохраняет расширение", () => {
    const names = [
      "Аврора_в_бордовом_кресле.png",
      "Снимок экрана 2026-12-25 в 21.28.39.png",
      "фото (1).jpg",
      "ёжик.HEIC",
      "картинка.heif",
      "日本語.webp",
      "😀.png",
      "...png",
      "без_расширения",
      "очень_длинное_имя_".repeat(20) + ".png",
    ];
    for (const name of names) {
      const safe = storageSafeFileName(name);
      const path = "7d942739-d577-43f1-b476-06bd05009451/chat/my3bqg9d-qagizg-" + safe;
      expect(STORAGE_KEY.test(path), name + " -> " + safe).toBe(true);
      expect(safe.startsWith(".")).toBe(false);
      expect(safe.length).toBeLessThanOrEqual(80);
    }
    expect(storageSafeFileName("ёжик.HEIC")).toMatch(/\.heic$/);
    expect(storageSafeFileName("очень_длинное_имя_".repeat(20) + ".png")).toMatch(/\.png$/);
  });

  it("аудио-референсы с кириллицей в имени тоже получают допустимый ключ", () => {
    expect(STORAGE_KEY.test(sanitizeAudioSlug("Голос Авроры.mp3"))).toBe(true);
    const path = audioRefStoragePath("user-1", "Голос Авроры.ogg", "mp3", 1766397600000, "abcd1234");
    expect(STORAGE_KEY.test(path)).toBe(true);
    expect(audioRefStoragePath("user-1", "tg-voice.ogg", "mp3", 1766397600000, "abcd1234")).toBe(
      "user-1/audio-refs/1766397600000-abcd1234-tg-voice.mp3",
    );
  });
});
