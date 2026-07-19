"use client";

import * as React from "react";

import { Input } from "@/components/ui/input";
import type { UniversityOption } from "@/lib/universities";
import { normalizeUniversitySearchText } from "@/lib/universities";
import { cn } from "@/lib/utils";

type UniversityComboboxProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "list" | "type" | "value" | "onChange"
> & {
  initialOptions?: UniversityOption[];
  onOptionSelect?: (option: UniversityOption) => void;
  onQueryChange?: (query: string) => void;
};

const searchDelayMilliseconds = 250;
const minimumSearchLength = 2;

export function UniversityCombobox({
  initialOptions = [],
  defaultValue,
  id = "university",
  className,
  onBlur,
  onFocus,
  onKeyDown,
  onOptionSelect,
  onQueryChange,
  ...inputProps
}: UniversityComboboxProps) {
  const generatedId = React.useId();
  const listboxId = `${id || generatedId}-options`;
  const [query, setQuery] = React.useState(() => inputValue(defaultValue));
  const [results, setResults] = React.useState(() => filterOptions(initialOptions, inputValue(defaultValue)));
  const [isOpen, setIsOpen] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(false);
  const [searchError, setSearchError] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(-1);
  const queryToSkip = React.useRef<string | null>(null);

  React.useEffect(() => {
    const trimmedQuery = query.trim();
    if (queryToSkip.current === query) {
      queryToSkip.current = null;
      return;
    }
    if (trimmedQuery.length < minimumSearchLength) {
      return;
    }

    let cancelled = false;
    let controller: AbortController | undefined;
    const timer = window.setTimeout(async () => {
      controller = new AbortController();
      try {
        const response = await fetch(`/api/universities?q=${encodeURIComponent(trimmedQuery)}`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`University search failed with status ${response.status}`);
        }
        const payload = await response.json() as { universities?: unknown };
        if (!cancelled) {
          setResults(Array.isArray(payload.universities) ? payload.universities as UniversityOption[] : []);
          setSearchError(false);
        }
      } catch (error) {
        if (!cancelled && !(error instanceof DOMException && error.name === "AbortError")) {
          setSearchError(true);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }, searchDelayMilliseconds);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller?.abort();
    };
  }, [query]);

  function selectOption(option: UniversityOption) {
    queryToSkip.current = option.name;
    setQuery(option.name);
    setResults([option]);
    setIsOpen(false);
    setIsLoading(false);
    setActiveIndex(-1);
    setSearchError(false);
    onOptionSelect?.(option);
  }

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const nextQuery = event.target.value;
    queryToSkip.current = null;
    setQuery(nextQuery);
    setResults(filterOptions(initialOptions, nextQuery));
    setIsOpen(true);
    setIsLoading(nextQuery.trim().length >= minimumSearchLength);
    setSearchError(false);
    setActiveIndex(-1);
    onQueryChange?.(nextQuery);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    onKeyDown?.(event);
    if (event.defaultPrevented || event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((current) => results.length ? (current + 1) % results.length : -1);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((current) => results.length ? (current <= 0 ? results.length - 1 : current - 1) : -1);
      return;
    }
    if (event.key === "Enter" && isOpen && activeIndex >= 0 && results[activeIndex]) {
      event.preventDefault();
      selectOption(results[activeIndex]);
      return;
    }
    if (event.key === "Escape" && isOpen) {
      event.preventDefault();
      setIsOpen(false);
      setActiveIndex(-1);
    }
  }

  const showPopup = isOpen && (
    results.length > 0
    || isLoading
    || searchError
    || query.trim().length >= minimumSearchLength
  );
  const activeOptionId = activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined;

  return (
    <div className="relative">
      <Input
        {...inputProps}
        id={id}
        type="text"
        value={query}
        className={className}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showPopup}
        aria-controls={listboxId}
        aria-activedescendant={activeOptionId}
        autoComplete="off"
        onChange={handleChange}
        onFocus={(event) => {
          onFocus?.(event);
          if (!event.defaultPrevented) {
            setResults((current) => current.length ? current : filterOptions(initialOptions, query));
            setIsOpen(true);
          }
        }}
        onBlur={(event) => {
          onBlur?.(event);
          if (!event.defaultPrevented) {
            setIsOpen(false);
            setActiveIndex(-1);
          }
        }}
        onKeyDown={handleKeyDown}
      />

      {showPopup ? (
        <div className="absolute z-50 mt-1 max-h-72 w-full overflow-y-auto rounded-md border bg-background text-foreground shadow-md">
          {isLoading ? (
            <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
              Searching universities…
            </p>
          ) : null}

          {searchError ? (
            <p role="alert" className="border-b px-3 py-2 text-sm text-destructive">
              University search is temporarily unavailable. You can still enter a new institution.
            </p>
          ) : null}

          <div
            id={listboxId}
            role="listbox"
            aria-label="University suggestions"
            className={results.length ? "py-1" : undefined}
          >
            {results.map((university, index) => {
              const optionId = `${listboxId}-option-${index}`;
              const isActive = index === activeIndex;
              return (
                <div
                  id={optionId}
                  key={university.id}
                  role="option"
                  aria-selected={isActive}
                  className={cn(
                    "cursor-pointer px-3 py-2 text-sm",
                    isActive ? "bg-accent text-accent-foreground" : "hover:bg-accent/60",
                  )}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    selectOption(university);
                  }}
                  onMouseEnter={() => setActiveIndex(index)}
                >
                  <p className="font-medium leading-5">{university.name}</p>
                  <p className="text-xs leading-5 text-muted-foreground">
                    {universityMetadata(university)}
                  </p>
                  {university.matchedAlias ? (
                    <p className="text-xs leading-5 text-muted-foreground">
                      Matched alias: {university.matchedAlias}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>

          {!isLoading && !searchError && results.length === 0 ? (
            <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
              No matching universities. You can continue with a new institution.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function inputValue(defaultValue: UniversityComboboxProps["defaultValue"]): string {
  if (Array.isArray(defaultValue)) {
    return String(defaultValue[0] ?? "");
  }
  return defaultValue === undefined ? "" : String(defaultValue);
}

function filterOptions(options: UniversityOption[], query: string): UniversityOption[] {
  const normalizedQuery = normalizeUniversitySearchText(query);
  if (!normalizedQuery) {
    return options;
  }
  return options.filter((university) => [
    university.name,
    university.city,
    university.stateProvince,
    university.country,
    university.region,
    university.matchedAlias ?? "",
  ].some((value) => normalizeUniversitySearchText(value).includes(normalizedQuery)));
}

function universityMetadata(university: UniversityOption): string {
  const location = [university.city, university.stateProvince, university.country]
    .filter(Boolean)
    .join(", ");
  return [location, university.region].filter(Boolean).join(" · ");
}
