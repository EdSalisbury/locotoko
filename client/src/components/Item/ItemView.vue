<template>
  <b-card>
    <b-card-title>Item</b-card-title>
    <b-card-body>
      <b-table stacked :items="item" :fields="fields">
        <template #cell(itemImage)="data">
          <ImageView :images="data.item.images" />
        </template>
        <template #cell(ebayListingId)="data">
          <a :href="'https://www.ebay.com/itm/' + data.item.ebayListingId" target="_blank">
            {{ data.item.ebayListingId }}
          </a>
        </template>

        <template #cell(ebayConditionId)="data">
          {{ conditionLabel(data.item) }}
        </template>

        <template #cell(description)="data">
          <div style="white-space: pre">
            {{ data.item.description }}
          </div>
        </template>
        <template #cell(specifics)="data">
          <div v-for="(specific, index) in data.item.specifics" :key="'specific_' + index">
            {{ specific.key }}: {{ specific.value }}
          </div>
        </template>
        <template #cell(actions)="data">
          <router-link :to="{ path: '/editItem/' + data.item.id, query: $route.query.back ? { back: $route.query.back } : {} }">
            <b-button class="p-1 m-1" variant="primary">
              <i class="bi bi-pencil-fill" />
            </b-button>
          </router-link>
          <b-button class="p-1 m-1" variant="primary" @click="listItem(data.item.id)"> eBay</b-button>

          <b-button class="p-1 m-1" variant="danger" @click="deleteItem(data.item.id)">
            <i class="bi bi-trash-fill" />
          </b-button>
        </template>
      </b-table>
    </b-card-body>
  </b-card>
</template>

<script>
import api from "../../api";
import itemUtils from "./itemUtils";
import ImageView from "@/components/ImageView";
import { returnPath } from "@/listView";
import util from "@/util";
import { conditionName } from "@/cardCondition";

export default {
  components: {
    ImageView,
  },
  data() {
    return {
      item: [{}],
      conditions: [],
      fields: [
        { key: "title", label: "Title" },
        { key: "quantity", label: "Quantity" },
        { key: "price", label: "Price" },
        { key: "soldPrice", label: "Sold Price" },
        { key: "location", label: "Location" },
        { key: "ebayConditionId", label: "Condition" },
        {
          key: "description",
          label: "Description",
        },
        { key: "specifics", label: "Specifics" },
        {
          key: "ebayCategoryName",
          label: "eBay Category",
        },
        { key: "listedAt", label: "Listed At" },
        { key: "soldAt", label: "Sold At" },
        { key: "endedAt", label: "Ended At" },
        { key: "shippedAt", label: "Shipped At" },
        {
          key: "listingUserId",
          label: "Listing User",
        },
        {
          key: "shippingUserId",
          label: "Shipping User",
        },
        { key: "ownerId", label: "Owner" },
        { key: "acquisitionId", label: "Acquisition ID" },
        {
          key: "shipWeightPounds",
          label: "Ship Weight Pounds",
        },
        {
          key: "shipWeightOunces",
          label: "Ship Weight Ounces",
        },

        {
          key: "shipSizeHeightInches",
          label: "Ship Size Height Inches",
        },
        {
          key: "shipSizeWidthInches",
          label: "Ship Size Width Inches",
        },
        {
          key: "shipSizeDepthInches",
          label: "Ship Size Length Inches",
        },
        { key: "ebayListingId", label: "eBay Item ID" },
        { key: "itemImage", label: "Images" },
        { key: "actions", label: "Actions" },
      ],
    };
  },
  async created() {
    const itemId = this.$route.params.id;
    this.token = this.$cookie.get("token");
    if (!this.token) {
      this.$router.push({ path: "/login" });
    }
    this.item = [await api.getItem(this.token, itemId)];
    await this.loadConditions(this.item[0].ebayCategoryId);
  },
  methods: {
    // The category's condition names, so the page shows "Very Good", not 4000.
    async loadConditions(categoryId) {
      const id = Number(categoryId) || 0;
      if (!id) {
        return;
      }
      try {
        this.conditions = await util.getEbayConditionOptions(this.token, id);
      } catch (err) {
        console.error(err);
      }
    },
    conditionLabel(item) {
      return conditionName(item, this.conditions);
    },
    async listItem(id) {
      await itemUtils.listItem(id, this);
    },
    // Used a URL built from an env variable that isn't set in production, and
    // then updated a list this page doesn't have. Now goes through the API and
    // returns to the item list.
    async deleteItem(id) {
      const response = await api.deleteItem(this.token, id);
      if (response.ok) {
        this.$toast.success("Deleted item successfully");
        this.$router.push(returnPath(this.$route));
      } else {
        this.$toast.error("Unable to delete item");
        console.error(response);
      }
    },
  },
};
</script>
