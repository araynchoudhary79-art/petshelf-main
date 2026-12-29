import { Injectable, Logger } from "@nestjs/common";

export interface PasswordResetNotification {
  email: string;
  token: string;
  expiresAt: Date;
}

export interface PasswordResetNotifier {
  sendResetToken(notification: PasswordResetNotification): Promise<void>;
}

export const PASSWORD_RESET_NOTIFIER = Symbol("PASSWORD_RESET_NOTIFIER");

/**
 * Default noop/logger notifier until the Notifications module wires email delivery.
 * Never logs the raw reset token.
 */
@Injectable()
export class NoopPasswordResetNotifier implements PasswordResetNotifier {
  private readonly logger = new Logger(NoopPasswordResetNotifier.name);

  async sendResetToken(notification: PasswordResetNotification): Promise<void> {
    this.logger.log(
      `Password reset token generated for ${notification.email} (expires ${notification.expiresAt.toISOString()})`,
    );
  }
}
