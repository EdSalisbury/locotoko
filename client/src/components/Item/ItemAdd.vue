<template>
  <b-card>
    <b-card-title>Add Item</b-card-title>
    <b-card-body>
      <b-form @submit="onSubmit">
        <ItemForm
          mode="add"
          :item="form"
          :template-options="templateOptions"
          :users="users"
          :owners="owners"
          :acquisitions="acquisitions"
          :conditions="conditions"
          :ebay-card-condition-options="ebayCardConditionOptions"
          :show-card-condition="cardConditionApplies"
          :shipping-type-options="shippingTypeOptions"
          @change-template="changeTemplate"
          @lookup-product="lookupProduct"
          @change-category="changeCategory"
          @change-specifics="changeSpecifics"
          @change-shipping-type="changeShippingType"
          @generate="generatePrompt"
          @photo-taken="photoTaken"
          @delete-image="deleteImage"
          @move-image-left="moveImageLeft"
          @move-image-right="moveImageRight"
        />

        <b-button type="submit" variant="primary" style="margin-top: 10px">Add</b-button>
        <b-button variant="secondary" style="margin-top: 10px" class="ms-2" @click="cancel">Cancel</b-button>
      </b-form>
    </b-card-body>
  </b-card>
</template>

<script>
import ItemForm from "./ItemForm.vue";
import api from "@/api";
import util from "@/util";
import { returnPath } from "@/listView";
import { takesCardCondition } from "@/cardCondition";
import axios from "axios";

export default {
  components: {
    ItemForm,
  },
  data() {
    return {
      users: [],
      owners: [],
      defaultOwnerId: "",
      shippingDiscount: 0.8, // Approximate eBay shipping discount
      imageSortKeys: [],
      templates: [],
      template: undefined,
      templateOptions: [],
      shippingTypeOptions: [],
      conditions: [],
      // The category the condition choices above are for (they arrive later).
      conditionsLoadedFor: 0,
      ebayCardConditionOptions: [],
      acquisitions: [],
      form: {
        title: "",
        quantity: 1,
        price: 0.0,
        description: "",
        ebayListingId: "",
        quantitySold: 0,
        // Shown disabled on Add (an item gets these once it's listed or
        // sold); not sent.
        soldAt: "",
        endedAt: "",
        listingUserId: this.$cookie.get("userId"),
        ebayCategoryId: 0,
        ebayConditionId: 0,
        ebayCardConditionValueId: "",
        location: "",
        ownerId: "",
        templateId: "",
        acquisitionId: "",
        shippingPrice: 0,
        shippingType: "99",
        weight: {
          pounds: 0,
          ounces: 0,
        },
        size: {
          width: 0,
          height: 0,
          length: 0,
        },
        images: [],
        specifics: [],
        prompt: "",
      },
    };
  },
  computed: {
    // Card Condition only for trading card singles set to Ungraded.
    cardConditionApplies() {
      const categoryId = Number(this.form.ebayCategoryId) || 0;
      const conditions = this.conditionsLoadedFor === categoryId ? this.conditions : [];
      return takesCardCondition(categoryId, this.form.ebayConditionId, conditions);
    },
  },
  watch: {
    "form.weight": {
      handler() {
        this.updateCalculatedShipping();
      },
      deep: true,
    },
    "form.size": {
      handler() {
        this.updateCalculatedShipping();
      },
      deep: true,
    },
    // The category can be picked by hand, set by a template or come with a
    // saved item; the condition choices follow it in every case.
    "form.ebayCategoryId"(categoryId) {
      this.loadConditions(categoryId);
    },
  },
  async created() {
    const token = this.$cookie.get("token");
    this.token = this.$cookie.get("token");
    if (!this.token) {
      this.$router.push({ path: "/login" });
      return;
    }
    this.templates = await api.getTemplates(token);
    this.templateOptions = await util.getTemplateOptions(token);
    this.shippingTypeOptions = util.getShippingTypeOptions();
    this.users = await util.getUserOptions(token);
    this.owners = await util.getOwnerOptions(token);
    const defaultOwner =
      this.owners.find((owner) => owner.text === "The Hoard") ?? this.owners[0];
    if (defaultOwner) {
      this.defaultOwnerId = defaultOwner.value;
      if (!this.form.ownerId && this.defaultOwnerId) {
        this.form.ownerId = this.defaultOwnerId;
      }
    }
    this.acquisitions = await util.getAcquisitionOptions(token);
    this.ebayCardConditionOptions = [
      { value: "400010", text: "Mint/Unplayed" },
      { value: "400015", text: "Lightly Played" },
      { value: "400016", text: "Moderately Played" },
      { value: "400017", text: "Heavily Played" },
    ];
    this.updateCalculatedShipping();
  },
  methods: {
    // Back to the list view this page was opened from, without adding.
    cancel() {
      this.$router.push(returnPath(this.$route));
    },
    async generatePrompt() {
      try {
        const enrichedPrompt = await this.enrichPromptWithScryfall(this.form.prompt);
        const payload = {
          prompt: enrichedPrompt,
        };

          // 🔥 Ensure specifics is an array of { key, value }
        payload.specifics = this.form.specifics.map(specific => ({
          key: specific.key,
          value: specific.value,
        }));

        console.log(payload);

        // Call the API (modify endpoint accordingly)
        const response = await api.generateListing(this.token, payload);

        // Update form values with the response
        if (response) {
          this.form.title = response.title || this.form.title;
          this.form.description = response.description || this.form.description;
          this.form.specifics = response.specifics || this.form.specifics;
        }

        console.log(response);
        
        this.$toast.success("Generated listing successfully!");
      } catch (error) {
        this.$toast.error("Failed to generate listing: " + (error.response?.data?.message || error.message));
        console.error(error);
      }
    },
    async changeCategory(event) {
      this.form.specifics = await util.getEbaySpecifics(this.$cookie.get("token"), event);
      this.ensureCardConditionSelection();
    },
    async loadConditions(categoryId) {
      const id = Number(categoryId) || 0;
      this.conditionsCategoryId = id;
      if (!id) {
        this.conditions = [];
        return;
      }
      try {
        const conditions = await util.getEbayConditionOptions(this.$cookie.get("token"), id);
        // Ignore an answer for a category that's no longer the chosen one.
        if (this.conditionsCategoryId === id) {
          this.conditions = conditions;
          this.conditionsLoadedFor = id;
          this.ensureCardConditionSelection();
        }
      } catch (err) {
        console.error(err);
      }
    },
    changeShippingType(event) {
      if (parseInt(event) === 1) {
        this.form.shippingPrice = 1;
      } else if (parseInt(event) == 2) {
        this.form.shippingPrice = 5;
      } else if (parseInt(event) == 3) {
        this.form.shippingPrice = 8;
      } else if (parseInt(event) == 4) {
        this.form.shippingPrice = 14;
      } else if (parseInt(event) == 5) {
        this.form.shippingPrice = 19;
      } else if (parseInt(event) === 99) {
        this.updateCalculatedShipping();
      }
    },
    updateCalculatedShipping() {
      if (parseInt(this.form.shippingType) !== 99) {
        return;
      }
      const pounds = parseInt(this.form.weight.pounds) || 0;
      const length = parseInt(this.form.size.length) || 0;
      const width = parseInt(this.form.size.width) || 0;
      const height = parseInt(this.form.size.height) || 0;

      // Rough dimensional weight calculation to better approximate postage
      const dimensionalWeight = Math.ceil((length * width * height) / 166) || 0;
      const billableWeight = Math.max(1, Math.max(pounds, dimensionalWeight));
      const baseRate = 5;
      const perPoundRate = 2;
      const rawPrice = baseRate + perPoundRate * billableWeight;
      const discounted = rawPrice * this.shippingDiscount;
      this.form.shippingPrice = Number(discounted.toFixed(2));
    },
    deleteImage(index) {
      this.form.images.splice(index, 1);
      this.imageSortKeys.splice(index, 1);
    },
    moveImageLeft(index) {
      if (index === 0) {
        return;
      }
      this.swapImages(index, index - 1);
    },
    moveImageRight(index) {
      if (index >= this.form.images.length - 1) {
        return;
      }
      this.swapImages(index, index + 1);
    },
    swapImages(a, b) {
      const tmp = this.form.images[a];
      this.form.images[a] = this.form.images[b];
      this.form.images[b] = tmp;
      const tmpKey = this.imageSortKeys[a];
      this.imageSortKeys[a] = this.imageSortKeys[b];
      this.imageSortKeys[b] = tmpKey;
    },
    // A card single set to Ungraded starts on the first card condition. Any
    // other item keeps whatever is stored, unshown and never sent.
    ensureCardConditionSelection() {
      if (this.cardConditionApplies) {
        if (!this.form.ebayCardConditionValueId && this.ebayCardConditionOptions.length) {
          this.form.ebayCardConditionValueId = this.ebayCardConditionOptions[0].value;
        }
      }
    },
    changeSpecifics() {
      const conditionName = this.conditions?.find((cond) => cond.value == this.form.ebayConditionId)?.text || "";
      if (this.template?.title) {
        let title = this.template.title;
        this.form.specifics.forEach((specific) => {
          title = title.replaceAll("${" + specific.key + "}", specific.value || "");
        });
        title = title.replaceAll("${Condition}", conditionName || "");
        this.form.title = title;
      }
      if (this.template?.description) {
        let description = this.template.description;
        this.form.specifics.forEach((specific) => {
          description = description.replaceAll("${" + specific.key + "}", specific.value || "");
        });
        description = description.replaceAll("${Condition}", conditionName || "");
        this.form.description = description;
      }
      this.ensureCardConditionSelection();
    },
    changeTemplate(event) {
      if (event === "0") {
        this.template = 0;
        this.form.ebayCategoryId = 0;
        this.conditions = [];
        this.form.specifics = [];
        this.form.shippingType = "99";
        this.changeShippingType(this.form.shippingType);
        this.form.ebayCardConditionValueId = "";
      } else {
        this.template = this.templates.find((template) => template.id === event);
        this.form.ebayCategoryId = this.template.ebayCategoryId || 0;
        this.form.specifics = JSON.parse(this.template.specifics) || [];

        console.log(JSON.parse(this.template.specifics));
        this.form.weight.pounds = this.template.shipWeightPounds || 0;
        this.form.weight.ounces = this.template.shipWeightOunces || 0;
        this.form.size.width = this.template.shipSizeWidthInches || 0;
        this.form.size.height = this.template.shipSizeHeightInches || 0;
        this.form.size.length = this.template.shipSizeDepthInches || 0;
        this.form.location = this.template.location || "";
        this.form.shippingType = String(this.template.shippingType ?? 99);
        this.changeShippingType(this.form.shippingType);
        this.changeSpecifics();
        this.ensureCardConditionSelection();
      }
    },
    async lookupProduct(upc) {
      if (upc.toString().length == 12) {
        const result = await api.lookupProduct(this.token, upc.toString());
        if (Object.keys(result).length > 0) {
          //this.form.specifics = [];
          Object.keys(result).forEach((key) => {
            let found = false;
            for (let i = 0; i < this.form.specifics.length; i++) {
              if (this.form.specifics[i].key === key) {
                this.form.specifics[i].value = String(result[key]).substring(0, 50);
                found = true;
              }
            }
            if (!found) {
              this.form.specifics.push({ key: key, value: String(result[key]).substring(0, 50) });
            }
          });
          this.changeSpecifics();
        } else {
          this.$toast.error("Unable to find item with UPC " + upc);
          this.form.upc = "";
        }
      }
    },
    async enrichPromptWithScryfall(prompt) {
      if (!prompt) {
        return prompt;
      }
      const match = prompt.match(/^MTG\s*-\s*(.*?)\s*-\s*(.*?)/i);
      if (!match) {
        return prompt;
      }

      const cardName = match[1].trim();
      const setName = match[2].trim();

      try {
        const response = await axios.get(
          `https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(cardName)}`,
        );
        const card = response.data;

        if (setName && card.set_name && !card.set_name.toLowerCase().includes(setName.toLowerCase())) {
          console.warn(`Set name mismatch: expected ${setName}, got ${card.set_name}`);
          return prompt;
        }

        return `${prompt}\n\nScryfall results:\n${JSON.stringify(card, null, 2)}`;
      } catch (err) {
        console.warn("Failed to fetch from Scryfall:", err.message || err);
        return prompt;
      }
    },
    photoTaken(payload) {
      const { data, sortKey } = this.normalizeImagePayload(payload);
      const insertIndex = this.imageSortKeys.findIndex((key) => key.localeCompare(sortKey) > 0);
      if (insertIndex === -1) {
        this.imageSortKeys.push(sortKey);
        this.form.images.push(data);
      } else {
        this.imageSortKeys.splice(insertIndex, 0, sortKey);
        this.form.images.splice(insertIndex, 0, data);
      }
    },
    normalizeImagePayload(payload) {
      if (typeof payload === "string") {
        return {
          data: payload,
          sortKey: `camera-${Date.now()}`,
        };
      }
      return {
        data: payload.data,
        sortKey: payload.name || `camera-${Date.now()}`,
      };
    },
    async onSubmit(event) {
      event.preventDefault();

      this.payload = JSON.parse(JSON.stringify(this.form));
      // Shown (disabled) only so Add matches Edit; a new item has neither.
      delete this.payload.soldAt;
      delete this.payload.endedAt;

      this.payload.ebayCategoryId = parseInt(this.payload.ebayCategoryId);
      this.payload.ebayConditionId = parseInt(this.payload.ebayConditionId);
      this.payload.quantity = parseInt(this.payload.quantity);

      this.payload.shipWeightPounds = parseInt(this.payload.weight.pounds);
      this.payload.shipWeightOunces = parseInt(this.payload.weight.ounces);

      this.payload.shipSizeWidthInches = parseInt(this.payload.size.width);
      this.payload.shipSizeHeightInches = parseInt(this.payload.size.height);
      this.payload.shipSizeDepthInches = parseInt(this.payload.size.length);

      this.payload.price = parseFloat(this.payload.price).toFixed(2);

      this.payload.shippingType = parseInt(this.payload.shippingType);
      this.payload.shippingPrice = Number(this.payload.shippingPrice).toFixed(2);

      if (!this.payload.ownerId && this.defaultOwnerId) {
        this.payload.ownerId = this.defaultOwnerId;
      }

      const cardConditionValue = parseInt(this.form.ebayCardConditionValueId);
      if (this.cardConditionApplies && !Number.isNaN(cardConditionValue)) {
        this.payload.ebayCardConditionValueId = cardConditionValue;
      } else {
        delete this.payload.ebayCardConditionValueId;
      }

      this.payload.specifics = JSON.stringify(this.payload.specifics);
      try {
        await api.createItem(this.token, this.payload);
        this.$toast.success("Add Item Successful");
        this.$router.push(returnPath(this.$route));
      } catch (err) {
        this.$toast.error("Add Item Unsuccessful!<br />Reasons:<br />" + err.response.data.ShortMessage, {
          duration: 0,
        });
        console.error(err);
      }
    },
  },
};
</script>
