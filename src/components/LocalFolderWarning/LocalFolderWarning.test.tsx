// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ImageSource } from "../../types/image.ts";

const mocks = vi.hoisted(() => ({
  imageSources: [] as ImageSource[],
  updateSettings: vi.fn(),
}));

vi.mock("../../contexts/useApp", () => ({
  useApp: () => ({
    settings: { imageSources: mocks.imageSources },
    updateSettings: mocks.updateSettings,
  }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const { LocalFolderWarning } = await import("./LocalFolderWarning.tsx");

describe("LocalFolderWarning", () => {
  beforeEach(() => {
    mocks.updateSettings.mockReset();
  });
  afterEach(() => cleanup());

  it("stays hidden when the local folder source is off", () => {
    mocks.imageSources = ["moemoe"];
    render(<LocalFolderWarning />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("warns when the source was forced on in an unsupported browser", () => {
    // jsdom has no directory picker, like Firefox and Safari.
    mocks.imageSources = ["moemoe", "local_folder"];
    render(<LocalFolderWarning />);
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(
      screen.getByText("localFolder.unsupported.description"),
    ).toBeTruthy();
  });

  it("removes only the local folder source on request", () => {
    mocks.imageSources = ["moemoe", "local_folder"];
    render(<LocalFolderWarning />);
    fireEvent.click(screen.getByText("localFolder.unsupported.remove"));
    expect(mocks.updateSettings).toHaveBeenCalledWith({
      imageSources: ["moemoe"],
    });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("never leaves the app without a source", () => {
    mocks.imageSources = ["local_folder"];
    render(<LocalFolderWarning />);
    fireEvent.click(screen.getByText("localFolder.unsupported.remove"));
    expect(mocks.updateSettings).toHaveBeenCalledWith({
      imageSources: ["moemoe"],
    });
  });

  it("can be dismissed without changing settings", () => {
    mocks.imageSources = ["moemoe", "local_folder"];
    render(<LocalFolderWarning />);
    fireEvent.click(screen.getByText("localFolder.unsupported.keep"));
    expect(mocks.updateSettings).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
