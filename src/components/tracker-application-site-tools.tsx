"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";

import { updateApplicationStatusAction } from "@/app/actions/applications";
import { useWebMcpTools } from "@/components/use-webmcp-tools";
import { initialApplicationStatusActionState } from "@/lib/action-states";
import {
  applicationStatuses,
  type ApplicationStatus,
} from "@/lib/domain-values";
import {
  requireWebMcpObject,
  webMcpWriteAnnotations,
  type WebMcpTool,
} from "@/lib/webmcp";

type UpdateApplicationStatus = typeof updateApplicationStatusAction;

type TrackerApplicationSiteToolsOptions = {
  applicationId: string;
  seasonSlug: string;
  updateApplicationStatus: UpdateApplicationStatus;
  refresh: () => void;
};

export function TrackerApplicationSiteTools(
  {
    applicationId,
    seasonSlug,
  }: Omit<TrackerApplicationSiteToolsOptions, "updateApplicationStatus" | "refresh">,
) {
  const router = useRouter();
  const tools = useMemo(
    () => createTrackerApplicationSiteTools({
      applicationId,
      seasonSlug,
      updateApplicationStatus: updateApplicationStatusAction,
      refresh: () => router.refresh(),
    }),
    [applicationId, router, seasonSlug],
  );
  useWebMcpTools(tools);
  return null;
}

export function createTrackerApplicationSiteTools({
  applicationId,
  seasonSlug,
  updateApplicationStatus,
  refresh,
}: TrackerApplicationSiteToolsOptions): WebMcpTool[] {
  return [
    {
      name: "update_current_tracker_application",
      description:
        "Update the status of the private tracker application currently open. If provided, the optional note replaces its saved private notes and is also recorded in a new private timeline event. Repeating a request with a note records another event.",
      inputSchema: {
        type: "object",
        properties: {
          status: {
            type: "string",
            enum: [...applicationStatuses],
            description: "The new application status.",
          },
          note: {
            type: "string",
            maxLength: 5000,
            description:
              "Optional private note that replaces the saved notes and is recorded in the timeline.",
          },
        },
        required: ["status"],
        additionalProperties: false,
      },
      annotations: webMcpWriteAnnotations,
      execute: async (input) => {
        const record = requireWebMcpObject(input, ["status", "note"]);
        if (
          typeof record.status !== "string"
          || !applicationStatuses.includes(record.status as ApplicationStatus)
        ) {
          throw new Error("Choose a valid application status.");
        }
        if (
          record.note !== undefined
          && (typeof record.note !== "string" || record.note.length > 5000)
        ) {
          throw new Error("note must be a string no longer than 5000 characters.");
        }
        const status = record.status as ApplicationStatus;
        const note = typeof record.note === "string" ? record.note.trim() : "";
        const trackerHref = `/dashboard/tracker/${encodeURIComponent(applicationId)}?season=${encodeURIComponent(seasonSlug)}`;
        const trackerUrl = new URL(trackerHref, window.location.origin).href;

        const formData = new FormData();
        formData.set("applicationId", applicationId);
        formData.set("status", status);
        formData.set("note", note);
        const result = await updateApplicationStatus(
          initialApplicationStatusActionState,
          formData,
        );
        if (result.status !== "success") {
          throw new Error(result.message || "Unable to update this tracker application.");
        }
        if (!result.result) {
          throw new Error("The tracker update returned an invalid result.");
        }

        if (result.result.changed) {
          refresh();
        }
        return {
          updated: result.result.changed,
          applicationId,
          previousStatus: result.result.previousStatus,
          status: result.result.status,
          noteRecorded: result.result.noteRecorded,
          notesReplaced: result.result.notesReplaced,
          trackerUrl,
          ...(result.result.changed
            ? {}
            : { reason: "The application already has this status and no note was provided." }),
        };
      },
    },
  ];
}
