import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";

import { PrismaService } from "../prisma/prisma.service";
import { PtouchService } from "../ptouch/ptouch.service";
import { ConfigService } from "@nestjs/config";
import { CreateItemDto, EditItemDto } from "./dto";
import { decodeSpecialChars, getWeeksDiff } from "../util";
import { EbayCategoryService } from "../ebay-category/ebay-category.service";
import { doesNotReject } from "assert";
import { changedSinceWhere } from "./changed-since";

@Injectable()
export class ItemService {
  itemSelection = {
    id: true,
    title: true,
    ebayCategoryId: true,
    ebayCardConditionValueId: true,
    ebayListingId: true,
    ownerId: true,
    owner: true,
    listingUserId: true,
    acquisitionId: true,
    location: true,
    quantity: true,
    quantitySold: true,
    soldAt: true,
    updatedAt: true,
    createdAt: true,
    shipWeightPounds: true,
    price: true,
    ready: true,
    listedAt: true,
    endedAt: true,
    shippedAt: true,
    soldPrice: true,
    markdownPct: true,
    shippingPrice: true,
    shippingType: true,
    currentPrice: true,
    identifyStatus: true,
    identifyError: true,
  };

  categories = [];

  ownerMap = (item) => ({
    ...item,
    owner: item.owner.name,
  });

  categoryMap = (item) => ({
    ...item,
    // Category 0 stands in on a draft from photos that has no category yet.
    ebayCategoryName: item.ebayCategoryId === 0 ? "" : decodeSpecialChars(
      this.categories.find((category) => item.ebayCategoryId === category.id)
        ?.name || "",
    ),
  });

  locationMap = (item) => ({
    ...item,
    location: item.location || "Unknown",
  });

  totalPriceMap = (item) => ({
    ...item,
    totalPrice: (
      (parseFloat(item.price.toString()) +
        parseFloat(item.shippingPrice.toString())) *
      ((100 - item.markdownPct) / 100)
    ).toFixed(2),
  });

  weeksActiveMap = (item) => ({
    ...item,
    weeksActive: getWeeksDiff(item.listedAt, new Date()),
  });

  titleMap = (item) => ({
    ...item,
    title: item.title + "-" + item.id.slice(-4),
  });

  getStatus = (item) => {
    if (item.soldAt) {
      return "sold";
    }
    if (item.endedAt) {
      return "ended";
    }
    if (item.ebayListingId !== "") {
      return "active";
    }
    return "draft";
  };

  statusMap = (item) => ({
    ...item,
    status: this.getStatus(item),
  });

  constructor(
    private prisma: PrismaService,
    private ptouch: PtouchService,
    private config: ConfigService,
    private cat: EbayCategoryService,
  ) { }

  async getCategories() {
    if (this.categories.length === 0) {
      this.categories = await this.cat.getCategories();
    }
  }

  async getSoldItems() {
    await this.getCategories();
    const items = await this.prisma.item.findMany({
      select: this.itemSelection,
      where: { soldAt: { not: null } },
    });
    return items
      .map(this.titleMap)
      .map(this.weeksActiveMap)
      .map(this.totalPriceMap)
      .map(this.categoryMap)
      .map(this.locationMap)
      .map(this.statusMap)
      .map(this.ownerMap);
  }

  async getActiveItems() {
    await this.getCategories();
    let items = await this.prisma.item.findMany({
      select: this.itemSelection,
    });

    items = items.filter(
      (item) => item.ebayListingId !== "" && !item.soldAt && !item.endedAt,
    );
    return items
      .map(this.titleMap)
      .map(this.weeksActiveMap)
      .map(this.totalPriceMap)
      .map(this.categoryMap)
      .map(this.locationMap)
      .map(this.statusMap)
      .map(this.ownerMap);
  }

  async getDraftItems() {
    await this.getCategories();
    const items = await this.prisma.item.findMany({
      select: this.itemSelection,
      where: { ebayListingId: "" },
    });

    return items
      .map(this.titleMap)
      .map(this.weeksActiveMap)
      .map(this.totalPriceMap)
      .map(this.categoryMap)
      .map(this.locationMap)
      .map(this.statusMap)
      .map(this.ownerMap);
  }

  async getItems() {
    await this.getCategories();
    const items = await this.prisma.item.findMany({
      select: this.itemSelection,
    });
    return items
      .map(this.titleMap)
      .map(this.weeksActiveMap)
      .map(this.totalPriceMap)
      .map(this.categoryMap)
      .map(this.locationMap)
      .map(this.statusMap)
      .map(this.ownerMap);
  }

  // The rows the items list needs to refresh: new items and ones saved since
  // the newest change it holds (a draft finishing or failing identification,
  // an edit in another tab), in the same shape as getItems.
  async getItemsChangedSince(since: Date) {
    await this.getCategories();
    const items = await this.prisma.item.findMany({
      select: this.itemSelection,
      where: changedSinceWhere(since),
    });
    return items
      .map(this.titleMap)
      .map(this.weeksActiveMap)
      .map(this.totalPriceMap)
      .map(this.categoryMap)
      .map(this.locationMap)
      .map(this.statusMap)
      .map(this.ownerMap);
  }

  async getItemById(itemId: string) {
    await this.getCategories();
    try {
      const item = await this.prisma.item.findUnique({
        where: { id: itemId },
      });
      const items = [item];
      const mappedItems = items
        .map(this.titleMap)
        .map(this.weeksActiveMap)
        .map(this.totalPriceMap)
        .map(this.categoryMap)
        .map(this.locationMap)
        .map(this.statusMap);
      return mappedItems[0];
    } catch {
      throw new NotFoundException();
    }
  }

  async printItemLabel(itemId: string) {
    const item = await this.prisma.item.findUnique({
      where: { id: itemId },
    });
    // Throw if the item doesn't exist
    if (!item) {
      throw new NotFoundException();
    }

    const base_url = this.config.get("VUE_APP_API_BASE_URL");
    const url = `${base_url}/viewItem/${item.id}`;
    try {
      await this.ptouch.printItemLabel(url, item.id, item.title);
    } catch (e) {
      throw new ServiceUnavailableException("Unable to connect to printer");
    }
  }

  async createItem(dto: CreateItemDto) {
    const listingUser = await this.prisma.user.findUnique({
      where: {
        id: dto.listingUserId,
      },
    });

    if (!listingUser) {
      throw new BadRequestException("Invalid listing user ID");
    }

    const owner = await this.prisma.owner.findUnique({
      where: {
        id: dto.ownerId,
      },
    });

    if (!owner) {
      throw new BadRequestException("Invalid Owner ID");
    }

    if (dto.shippingUserId) {
      const shippingUser = await this.prisma.user.findUnique({
        where: {
          id: dto.shippingUserId,
        },
      });
      if (!shippingUser) {
        throw new BadRequestException();
      }
    }

    try {
      const item = await this.prisma.item.create({
        data: {
          ...dto,
        },
      });
      return item;
    } catch (e) {
      console.error("Cannot create item: " + e);
      throw new BadRequestException(e);
    }
  }

  async editItemById(itemId: string, end: Boolean, dto: EditItemDto) {
    // get the Item by id
    const item = await this.prisma.item.findUnique({
      where: {
        id: itemId,
      },
    });

    // Throw if the item doesn't exist
    if (!item) {
      throw new NotFoundException();
    }

    // Fix blank image issue
    //dto.images = dto.images.filter((image) => image !== "");

    if (end) {
      return this.prisma.item.update({
        where: {
          id: itemId,
        },
        data: {
          endedAt: new Date().toISOString()
        },
      });
    }

    return this.prisma.item.update({
      where: {
        id: itemId,
      },
      data: {
        ...dto,
      },
    });
  }

  async deleteItemById(itemId: string) {
    // get the item by id
    const item = await this.prisma.item.findUnique({
      where: {
        id: itemId,
      },
    });

    // Throw if the Item doesn't exist
    if (!item) {
      throw new NotFoundException();
    }

    return this.prisma.item.delete({
      where: {
        id: itemId,
      },
    });
  }
}
