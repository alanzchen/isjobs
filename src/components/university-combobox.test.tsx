import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UniversityCombobox } from "@/components/university-combobox";
import type { UniversityOption } from "@/lib/universities";

const minnesota: UniversityOption = {
  id: "university_1",
  name: "University of Minnesota",
  city: "Minneapolis",
  stateProvince: "Minnesota",
  country: "United States",
  region: "North America",
  matchedAlias: "UMN",
};

const carnegieMellon: UniversityOption = {
  id: "university_2",
  name: "Carnegie Mellon University",
  city: "Pittsburgh",
  stateProvince: "Pennsylvania",
  country: "United States",
  region: "North America",
};

describe("UniversityCombobox", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("debounces and URL-encodes full-database searches", async () => {
    fetchMock.mockResolvedValue(responseWith([minnesota]));
    render(<UniversityCombobox name="university" />);

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "Minn &" } });
    await act(() => vi.advanceTimersByTimeAsync(249));
    expect(fetchMock).not.toHaveBeenCalled();

    await act(() => vi.advanceTimersByTimeAsync(1));

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/universities?q=Minn%20%26",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(screen.getByRole("option", { name: /University of Minnesota/i })).toBeVisible();
  });

  it("does not request queries shorter than two characters", async () => {
    render(<UniversityCombobox name="university" initialOptions={[minnesota]} />);

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "m" } });
    await act(() => vi.advanceTimersByTimeAsync(500));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("option", { name: /University of Minnesota/i })).toBeVisible();
  });

  it("shows loading plus returned location, region, and alias metadata", async () => {
    const request = deferred<Response>();
    fetchMock.mockReturnValue(request.promise);
    render(<UniversityCombobox name="university" />);

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "minn" } });
    await act(() => vi.advanceTimersByTimeAsync(250));
    expect(screen.getByRole("status")).toHaveTextContent("Searching universities");
    expect(screen.getByRole("combobox")).toHaveAttribute(
      "aria-controls",
      screen.getByRole("listbox").id,
    );

    await act(async () => request.resolve(responseWith([minnesota])));

    const option = screen.getByRole("option", { name: /University of Minnesota/i });
    expect(option.parentElement?.parentElement).toHaveClass("bg-background");
    expect(within(option).getByText("Minneapolis, Minnesota, United States · North America")).toBeVisible();
    expect(within(option).getByText("Matched alias: UMN")).toBeVisible();
  });

  it("renders the region without a leading separator when location data is absent", () => {
    const locationlessUniversity: UniversityOption = {
      ...minnesota,
      id: "university_locationless",
      name: "Locationless University",
      city: "",
      stateProvince: "",
      country: "",
      matchedAlias: undefined,
    };
    render(
      <UniversityCombobox
        name="university"
        initialOptions={[locationlessUniversity]}
      />,
    );

    fireEvent.focus(screen.getByRole("combobox"));
    const option = screen.getByRole("option", { name: /Locationless University/i });
    expect(option).toHaveTextContent("North America");
    expect(option).not.toHaveTextContent("· North America");
  });

  it("selects an option with the pointer", () => {
    const onUniversitySelect = vi.fn();
    render(
      <UniversityCombobox
        name="university"
        initialOptions={[minnesota]}
        onUniversitySelect={onUniversitySelect}
      />,
    );

    fireEvent.focus(screen.getByRole("combobox"));
    fireEvent.pointerDown(screen.getByRole("option", { name: /University of Minnesota/i }));

    expect(screen.getByRole("combobox")).toHaveValue("University of Minnesota");
    expect(onUniversitySelect).toHaveBeenCalledWith(minnesota);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("searches after reselecting an unchanged canonical value", async () => {
    fetchMock.mockResolvedValue(responseWith([minnesota]));
    render(
      <UniversityCombobox
        name="university"
        defaultValue="University of Minnesota"
        initialOptions={[minnesota]}
      />,
    );
    const input = screen.getByRole("combobox");

    fireEvent.focus(input);
    fireEvent.pointerDown(screen.getByRole("option", { name: /University of Minnesota/i }));
    fireEvent.change(input, { target: { value: "minn" } });
    await act(() => vi.advanceTimersByTimeAsync(250));

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/universities?q=minn",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("uses arrow keys and Enter to select without submitting the form", () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <UniversityCombobox
          name="university"
          initialOptions={[carnegieMellon, minnesota]}
        />
      </form>,
    );
    const input = screen.getByRole("combobox");

    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveAttribute("aria-activedescendant", expect.stringContaining("option-1"));
    fireEvent.keyDown(input, { key: "Enter" });

    expect(input).toHaveValue("University of Minnesota");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("closes on Escape without changing free text", () => {
    render(
      <UniversityCombobox
        name="university"
        defaultValue="Minn"
        initialOptions={[minnesota]}
      />,
    );
    const input = screen.getByRole("combobox");

    fireEvent.focus(input);
    expect(screen.getByRole("listbox")).toBeVisible();
    fireEvent.keyDown(input, { key: "Escape" });

    expect(input).toHaveValue("Minn");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("aborts stale searches and prevents their results from winning", async () => {
    const firstRequest = deferred<Response>();
    const secondRequest = deferred<Response>();
    fetchMock
      .mockReturnValueOnce(firstRequest.promise)
      .mockReturnValueOnce(secondRequest.promise);
    render(<UniversityCombobox name="university" />);
    const input = screen.getByRole("combobox");

    fireEvent.change(input, { target: { value: "mi" } });
    await act(() => vi.advanceTimersByTimeAsync(250));
    const firstSignal = fetchMock.mock.calls[0][1].signal as AbortSignal;

    fireEvent.change(input, { target: { value: "min" } });
    expect(firstSignal.aborted).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(250));
    await act(async () => secondRequest.resolve(responseWith([minnesota])));
    await act(async () => firstRequest.resolve(responseWith([carnegieMellon])));

    expect(screen.getByRole("option", { name: /University of Minnesota/i })).toBeVisible();
    expect(screen.queryByRole("option", { name: /Carnegie Mellon/i })).not.toBeInTheDocument();
  });

  it("communicates no matches while preserving a new institution value", async () => {
    fetchMock.mockResolvedValue(responseWith([]));
    render(<UniversityCombobox name="university" />);
    const input = screen.getByRole("combobox");

    fireEvent.change(input, { target: { value: "New Institute" } });
    await act(() => vi.advanceTimersByTimeAsync(250));

    expect(screen.getByRole("status")).toHaveTextContent("No matching universities");
    expect(input).toHaveValue("New Institute");
  });

  it("communicates request failures while preserving free text", async () => {
    fetchMock.mockRejectedValue(new Error("network unavailable"));
    render(<UniversityCombobox name="university" />);
    const input = screen.getByRole("combobox");

    fireEvent.change(input, { target: { value: "New Institute" } });
    await act(() => vi.advanceTimersByTimeAsync(250));

    expect(screen.getByRole("alert")).toHaveTextContent("University search is temporarily unavailable");
    expect(input).toHaveValue("New Institute");
  });

  it("preserves standard form and validation attributes", () => {
    render(
      <UniversityCombobox
        id="university"
        name="university"
        required
        minLength={2}
        maxLength={200}
        aria-invalid="true"
        aria-describedby="university-guidance university-error"
      />,
    );

    expect(screen.getByRole("combobox")).toHaveAttribute("id", "university");
    expect(screen.getByRole("combobox")).toHaveAttribute("name", "university");
    expect(screen.getByRole("combobox")).toBeRequired();
    expect(screen.getByRole("combobox")).toHaveAttribute("minlength", "2");
    expect(screen.getByRole("combobox")).toHaveAttribute("maxlength", "200");
    expect(screen.getByRole("combobox")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("combobox")).toHaveAttribute(
      "aria-describedby",
      "university-guidance university-error",
    );
  });
});

function responseWith(universities: UniversityOption[]): Response {
  return {
    ok: true,
    json: async () => ({ universities }),
  } as Response;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });
  return { promise, resolve, reject };
}
