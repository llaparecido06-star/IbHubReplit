import { describe, expect, it } from "vitest";
// Runtime-only boundary: frontend sources must not enter the API's TS project.
const helperPath = new URL("../../../../lib/api-client-react/src/people-directory.ts", import.meta.url).href;
const { directoryPage, directoryLike, directoryNameFilter, uniqueDirectoryPeople,
  PEOPLE_PAGE_SIZE, peopleDirectoryText } = await import(helperPath);

const people = Array.from({ length: 121 }, (_, i) => ({
  id: `person-${i}`, full_name: `Pessoa ${i}`, username: null, avatar_url: null,
  headline: null, plan: null, company: i % 2 ? "Empresa B" : "Empresa A",
}));
describe("people directory shared by web and mobile", () => {
  it("goes beyond initial 50, appends pages, and stops only at the last row", () => {
    const first = directoryPage(people.slice(0, 50), 121, 0);
    const second = directoryPage(people.slice(50, 100), 121, first.nextOffset!);
    const last = directoryPage(people.slice(100), 121, second.nextOffset!);
    expect(PEOPLE_PAGE_SIZE).toBe(50);
    expect(first.nextOffset).toBe(50);
    expect(second.nextOffset).toBe(100);
    expect(last.nextOffset).toBeUndefined();
    expect(uniqueDirectoryPeople([first, second, last])).toHaveLength(121);
    expect(second.people[0].id).toBe("person-50");
  });
  it("deduplicates identities across pages without using display names", () => {
    const first = directoryPage(people.slice(0, 50), 121, 0);
    const second = directoryPage([people[49], ...people.slice(50, 99)], 121, 50);
    expect(uniqueDirectoryPeople([first, second])).toHaveLength(99);
    expect(second.nextOffset).toBe(100);
  });
  it("company-only matching supports empty name queries and excludes missing companies", () => {
    const filtered = people.filter(p => p.company?.toLowerCase().includes("empresa b"));
    const first = directoryPage(filtered.slice(0, 50), filtered.length, 0);
    const last = directoryPage(filtered.slice(50), filtered.length, 50);
    expect(first.total).toBe(60);
    expect(last.nextOffset).toBeUndefined();
    expect(uniqueDirectoryPeople([first, last]).every((p: typeof people[number]) => p.company === "Empresa B")).toBe(true);
    expect(directoryPage([], 0, 0).nextOffset).toBeUndefined();
  });
  it("does not interpret punctuation as PostgREST syntax or SQL wildcard input", () => {
    const input = 'nome,ou.(campo),"teste"%_';
    const quoted = JSON.stringify(directoryLike(input));
    expect(directoryNameFilter(input)).toBe(["full_name", "username", "headline"].map(k => `${k}.ilike.${quoted}`).join(","));
    expect(directoryLike("A_B%")).toBe("%A\\_B\\%%");
  });
  it("surfaces incomplete source responses instead of silently skipping people", () => {
    expect(() => directoryPage([], null, 0)).toThrow();
    expect(() => directoryPage([], 60, 0)).toThrow();
    expect(() => directoryPage(people.slice(0, 20), 60, 0)).toThrow();
  });
  it("provides the same five-language interface on both platforms", () => {
    for (const locale of ["pt-BR", "en", "es", "fr", "it"])
      expect(peopleDirectoryText(locale).company).toBeTruthy();
    expect(peopleDirectoryText("unknown")).toEqual(peopleDirectoryText("pt-BR"));
  });
});
