import { Module } from "@nestjs/common";
import { EbayListingController } from "./ebay-listing.controller";
import { EbayListingService } from "./ebay-listing.service";
import { EbayCategoryService } from "../ebay-category/ebay-category.service";
import { EbayConditionService } from "../ebay-condition/ebay-condition.service";

@Module({
  controllers: [EbayListingController],
  providers: [EbayListingService, EbayCategoryService, EbayConditionService],
})
export class EbayListingModule {}
