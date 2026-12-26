import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import type { HomesteadCategory } from '../rules/homestead';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_MSG = { message: 'Use the date format YYYY-MM-DD' };
export class LineDto {
  @IsInt() @Min(2015) @Max(2100) propertyTaxYear: number;
  @IsInt() @Min(1) @Max(93) countyNumber: number;
  @IsString() @Length(9, 24) parcelId: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(10_000_000) schoolTax: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(10_000_000) collegeTax: number;
}
export class ClaimYearDto {
  @IsInt() @Min(2020) @Max(2100) taxYear: number;
  @IsOptional() @Matches(DATE, DATE_MSG) originalFiledOn?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => LineDto) lines: LineDto[];
}
export class EstimateDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => ClaimYearDto) years: ClaimYearDto[];
}
export class HomesteadDto {
  @IsIn(['age65', 'veteran_nonservice', 'physical_disability', 'developmental_disability', 'veteran_100', 'veteran_spouse', 'veteran_va_home', 'none']) category: HomesteadCategory;
  @IsOptional() @Matches(DATE, DATE_MSG) birthDate?: string;
  @IsOptional() @IsIn(['single', 'joint']) filingStatus?: 'single' | 'joint';
  @IsOptional() @IsNumber() @Min(0) householdIncome?: number;
  @IsOptional() @IsNumber() @Min(0) medicalExpenses?: number;
  @IsOptional() @IsInt() @Min(1) @Max(93) countyNumber?: number;
  @IsOptional() @IsNumber() @Min(0) homeValue?: number;
  @IsOptional() @IsNumber() @Min(0) annualTax?: number;
  @IsOptional() @IsBoolean() ownerOccupied?: boolean;
}
export class TaxpayerDto {
  @IsString() @Length(1, 60) firstName: string;
  @IsString() @Length(1, 60) lastName: string;
  @IsOptional() @IsString() @MaxLength(60) spouseFirstName?: string;
  @IsOptional() @IsString() @MaxLength(60) spouseLastName?: string;
  @IsString() @Length(3, 120) address: string;
  @IsString() @Length(2, 60) city: string;
  @Matches(/^[A-Z]{2}$/, { message: 'Use the two-letter state code' }) state: string;
  @Matches(/^\d{5}(-\d{4})?$/, { message: 'Enter a valid ZIP code' }) zip: string;
}
export class FilingDto extends ClaimYearDto {
  @ValidateNested() @Type(() => TaxpayerDto) taxpayer: TaxpayerDto;
  @IsOptional() @IsUUID() clientId?: string;
}
export class FilingStatusDto {
  @IsIn(['submitted', 'accepted', 'rejected']) status: 'submitted' | 'accepted' | 'rejected';
  @IsOptional() @Matches(DATE, DATE_MSG) submittedOn?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
export class PropertyDto {
  @IsString() @Length(3, 200) address: string;
  @IsInt() @Min(1) @Max(93) countyNumber: number;
  @IsString() @Length(9, 24) parcelId: string;
}
export class ClientDto {
  @IsString() @Length(1, 120) name: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(60) reference?: string;
}
export class BatchFormsDto { @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @IsUUID('4', { each: true }) filingIds: string[]; }
export class DeleteAccountDto { @IsString() @MaxLength(128) password: string; }
