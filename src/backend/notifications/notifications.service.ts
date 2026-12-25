import { Injectable, Logger } from '@nestjs/common';
import { Resend } from 'resend';
import { Twilio } from 'twilio';
import { SettingsService } from '../settings/settings.service';
import { maskEmail, maskPhone } from '../common/pii';
import { wrapBrandedEmailHtml } from '../common/brand-assets';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private settingsService: SettingsService) {}

  async sendEmail(to: string, subject: string, htmlContent: string) {
    const apiKey = await this.settingsService.getSecret('resendApiKey');
    const maskedTo = maskEmail(to);

    if (!apiKey) {
      this.logger.warn(
        `Email simulation to ${maskedTo} (No API key). Subject: ${subject}`,
      );
      return;
    }

    const resend = new Resend(apiKey);

    try {
      const { data, error } = await resend.emails.send({
        from: 'Warsztat FleetCore <powiadomienia@warsztat.atlashc.pl>',
        to: [to],
        subject: subject,
        html: wrapBrandedEmailHtml(htmlContent),
      });

      if (error) {
        this.logger.error(
          `Resend API Error when sending to ${maskedTo}: ${error.message}`,
        );
        return;
      }

      this.logger.log(`Email sent successfully to ${maskedTo}: ${data?.id}`);
      return data;
    } catch (error) {
      this.logger.error(`Failed to send email to ${maskedTo}`, error);
    }
  }

  async sendSms(to: string, message: string) {
    const twilioSid = await this.settingsService.getSecret('twilioAccountSid');
    const twilioAuthToken =
      await this.settingsService.getSecret('twilioAuthToken');
    const twilioPhone =
      await this.settingsService.getValue('twilioPhoneNumber');
    const maskedTo = maskPhone(to);

    if (!twilioSid || !twilioAuthToken || !twilioPhone) {
      this.logger.warn(
        `SMS simulation to ${maskedTo} (No Twilio config). Length: ${message.length}`,
      );
      return;
    }

    try {
      const twilioClient = new Twilio(twilioSid, twilioAuthToken);
      const response = await twilioClient.messages.create({
        body: message,
        from: twilioPhone,
        to: to,
      });
      this.logger.log(`SMS sent successfully to ${maskedTo}: ${response.sid}`);
      return response;
    } catch (error) {
      this.logger.error(`Failed to send SMS to ${maskedTo}`, error);
    }
  }
}
