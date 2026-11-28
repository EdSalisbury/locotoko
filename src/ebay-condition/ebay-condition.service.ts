import { Injectable } from "@nestjs/common";
import { EbayService } from "../ebay/ebay.service";
import axios from "axios";

interface ItemCondition {
  conditionId: string;
  conditionDescription: string;
  conditionHelpText?: string;
  // Extra details eBay asks for with this condition, such as "Card
  // Condition" (40001) for Ungraded trading card singles.
  conditionDescriptors?: { conditionDescriptorId: string }[];
}

@Injectable()
export class EbayConditionService {
  private ebayApiBaseUrl = "https://api.ebay.com";

  constructor(private ebay: EbayService) {}

  async getConditions(categoryId: number): Promise<string> {
    if (categoryId === 0) {
      return "";
    }

    try {
      const accessToken = await this.ebay.getAccessToken();
      const response = await axios.get(
        `${this.ebayApiBaseUrl}/sell/metadata/v1/marketplace/EBAY_US/get_item_condition_policies`,
        {
          params: {
            filter: `categoryIds:{${categoryId}}`,
          },
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
        }
      );

      if (response.data?.itemConditionPolicies?.[0]?.itemConditions) {
        const conditions: ItemCondition[] =
          response.data.itemConditionPolicies[0].itemConditions;
        return JSON.stringify(conditions.map((c) => ({
          ID: c.conditionId,
          DisplayName: c.conditionDescription,
          ...(c.conditionDescriptors?.length && {
            Descriptors: c.conditionDescriptors.map((d) => String(d.conditionDescriptorId)),
          }),
        })));
      }

      console.warn("⚠️  No conditions found in response for category:", categoryId);
      return "[]";
    } catch (error) {
      console.error("❌ eBay getItemConditionPolicies Error:", {
        categoryId,
        errorMessage: error?.message,
        errorResponse: error?.response?.data || error?.data,
        errorStatus: error?.response?.status,
        fullResponse: JSON.stringify(error?.response, null, 2),
      });
      throw error;
    }
  }
}
