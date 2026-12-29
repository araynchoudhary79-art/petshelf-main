import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Modal,
  Select,
  Skeleton,
  ToastProvider,
  useToast,
} from "./index";

function ToastTrigger() {
  const { toast } = useToast();
  return (
    <Button
      onClick={() =>
        toast({
          title: "Saved",
          description: "Your changes were saved.",
          variant: "success",
          durationMs: 0,
        })
      }
    >
      Show toast
    </Button>
  );
}

describe("UI primitives", () => {
  it("renders Button variants, loading, and disabled states", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    const { rerender } = render(
      <Button variant="primary" onClick={onClick}>
        Save
      </Button>,
    );

    const btn = screen.getByRole("button", { name: "Save" });
    await user.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button variant="danger" isLoading onClick={onClick}>
        Saving
      </Button>,
    );
    const loadingBtn = screen.getByRole("button", { name: "Saving" });
    expect(loadingBtn).toBeDisabled();
    expect(loadingBtn).toHaveAttribute("aria-busy", "true");
    await user.click(loadingBtn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("connects Input label, helper text, and error alert via ARIA", () => {
    const { rerender } = render(
      <Input label="Pincode" helperText="6 digits" placeholder="302017" />,
    );
    const input = screen.getByLabelText("Pincode");
    expect(input).toHaveAccessibleDescription("6 digits");

    rerender(<Input label="Pincode" error="Invalid pincode" required />);
    const invalidInput = screen.getByLabelText(/Pincode/);
    expect(invalidInput).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Invalid pincode");
  });

  it("renders Select options and supports selection", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Select
        label="Species"
        defaultValue="DOG"
        onChange={onChange}
        options={[
          { value: "DOG", label: "Dog" },
          { value: "CAT", label: "Cat" },
        ]}
      />,
    );

    const select = screen.getByLabelText("Species");
    await user.selectOptions(select, "CAT");
    expect(select).toHaveValue("CAT");
    expect(onChange).toHaveBeenCalled();
  });

  it("renders Badge, Card, and Skeleton", () => {
    render(
      <Card>
        <CardHeader>
          <CardTitle>Order summary</CardTitle>
        </CardHeader>
        <CardContent>
          <Badge variant="success">Confirmed</Badge>
          <Skeleton data-testid="skeleton" className="h-4 w-20" />
        </CardContent>
      </Card>,
    );

    expect(screen.getByText("Order summary")).toBeInTheDocument();
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    expect(screen.getByTestId("skeleton")).toHaveAttribute("aria-hidden", "true");
  });

  it("handles Modal open, Escape key close, and close button", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <Modal open onClose={onClose} title="Confirm action" description="Are you sure?">
        <p>Modal body</p>
      </Modal>,
    );

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Confirm action")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Close dialog" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("shows and dismisses Toast notifications with live status role", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ToastTrigger />
      </ToastProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Show toast" }));
    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Saved");

    await user.click(screen.getByRole("button", { name: "Dismiss notification: Saved" }));
    await waitFor(() => {
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });
  });
});
