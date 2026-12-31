/** @vitest-environment happy-dom */
/**
 * Eine geänderte Einstellung ist erst gespeichert, wenn der Server sie hat.
 * Am 31.12.2026 stand ein Wert dreimal „auf 1" und kam nie im Repo an: der
 * Knopf sitzt unter der letzten Gruppe, die Seite sagte am Feld nichts, und
 * Enter tat nichts. Diese Tests halten fest, was die Seite seitdem zeigt.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const get = vi.fn();
const post = vi.fn();
vi.mock("@/lib/adminAuth", () => ({
  callAdminGet: (...a: unknown[]) => get(...a),
  callAdminAction: (...a: unknown[]) => post(...a),
}));
vi.mock("@/lib/adminActionLog", () => ({ recordAction: vi.fn() }));

import AdminSettingsPage from "@/pages/admin/AdminSettingsPage";

const feld = (value: number, source: "override" | "default") => ({
  key: "AUTO_PROMOTE_EDGE_MAX", label: "Reife Kanten automatisch erheben, je Lauf (0 = aus)",
  group: "Begriffsnetz", type: "number" as const, min: 0, max: 5, step: 1, value, source, envDefault: 0,
});
const antwort = (value: number, source: "override" | "default") => ({
  ok: true, data: { ok: true, fields: [feld(value, source)], updatedAt: null },
});

beforeEach(() => { get.mockReset(); post.mockReset(); get.mockResolvedValue(antwort(0, "default")); });
afterEach(() => { cleanup(); });

const eingabe = () => screen.findByRole("spinbutton", { name: /Reife Kanten automatisch erheben/ });

describe("AdminSettingsPage", () => {
  it("sagt am Feld und in der Leiste, dass eine Änderung noch nicht gespeichert ist", async () => {
    render(<AdminSettingsPage />);
    const input = await eingabe();
    expect(screen.queryByText(/nicht gespeichert/i)).toBeNull();

    fireEvent.change(input, { target: { value: "1" } });

    expect(screen.getByText(/noch nicht gespeichert \(bisher 0\)/)).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/1 Änderung ist noch nicht gespeichert/);
    expect(post).not.toHaveBeenCalled();
  });

  it("speichert mit Enter im Feld und meldet erst danach „gespeichert“", async () => {
    post.mockImplementation(async () => { get.mockResolvedValue(antwort(1, "override")); return { ok: true, data: { updatedKeys: ["AUTO_PROMOTE_EDGE_MAX"] } }; });
    render(<AdminSettingsPage />);
    const input = await eingabe();
    fireEvent.change(input, { target: { value: "1" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(post).toHaveBeenCalledWith("config", { values: { AUTO_PROMOTE_EDGE_MAX: 1 } }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/gespeichert/));
    expect(await screen.findByText(/eigener Wert/)).toBeTruthy();
    expect(screen.queryByText(/noch nicht gespeichert/i)).toBeNull();
  });

  it("zeigt eine Ablehnung des Servers als Alarm und lässt die Änderung stehen", async () => {
    post.mockResolvedValue({ ok: false, error: "PUT admin-config: 403 — Resource not accessible" });
    render(<AdminSettingsPage />);
    const input = await eingabe();
    fireEvent.change(input, { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: /speichern/i }));

    const alarm = await screen.findByRole("alert");
    expect(alarm.textContent).toMatch(/Nicht gespeichert.*403/);
    expect((input as HTMLInputElement).value).toBe("1");
    expect(screen.getByText(/noch nicht gespeichert \(bisher 0\)/)).toBeTruthy();
  });

  it("warnt vor dem Verlassen der Seite nur, solange etwas ungespeichert ist", async () => {
    render(<AdminSettingsPage />);
    const input = await eingabe();
    const verlassen = () => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
    expect(verlassen()).toBe(false);
    fireEvent.change(input, { target: { value: "1" } });
    expect(verlassen()).toBe(true);
    fireEvent.change(input, { target: { value: "0" } });
    expect(verlassen()).toBe(false);
  });
});
