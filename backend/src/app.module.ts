import { Module } from '@nestjs/common';
import { FilingsService } from './modules/filings.service';
import { PaymentsController, PaymentsService } from './modules/payments';
import { AccountController, AdminController, CpaController, DocumentsController, FilingsController, PublicTaxController } from './modules/tax.controller';
import { OcrService } from './platform/ocr';
import { PlatformModule } from './platform/platform.module';

@Module({
  imports: [PlatformModule],
  controllers: [PublicTaxController, FilingsController, CpaController, DocumentsController, AccountController, AdminController, PaymentsController],
  providers: [FilingsService, PaymentsService, OcrService],
})
export class AppModule {}
