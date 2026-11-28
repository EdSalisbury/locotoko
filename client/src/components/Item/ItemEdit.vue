<template>
  <b-card>
    <b-card-title>Edit Item</b-card-title>
    <b-card-body>
      <b-alert :model-value="form.identifyStatus === 'identifying'" variant="info">
        Identifying this item from its photos… Reload in a minute to see what was filled in.
      </b-alert>
      <b-alert :model-value="form.identifyStatus === 'failed'" variant="danger">
        Identifying from the photos didn't finish: {{ form.identifyError }}. Fill in the rest by hand.
      </b-alert>
      <b-alert :model-value="!!form.identifyNotes || !!form.identifyLookups" variant="secondary">
        <template v-if="identifyNoteLines.length">
          <b>Also read from the photos:</b>
          <ul class="mb-0">
            <li v-for="(note, index) in identifyNoteLines" :key="index">{{ note }}</li>
          </ul>
        </template>
        <template v-if="identifyLookupLines.length">
          <b>Looked up:</b>
          <ul class="mb-0">
            <li v-for="(fact, index) in identifyLookupLines" :key="index">{{ fact }}</li>
          </ul>
        </template>
      </b-alert>
      <b-form @submit="onSubmit">
        <b-container fluid class="m-0 p-0">
          <b-row class="m-0 p-0">
            <b-col xs="6" class="m-0 ps-0 pe-2">
              <SelectInput
                v-model="form.templateId"
                label="Template"
                :options="templateOptions"
                @update:model-value="changeTemplate"
              />
            </b-col>
            <b-col xs="6" class="m-0 p-0">
              <TextInput v-model="form.upc" label="UPC" @update:model-value="lookupProduct" @keydown.enter.prevent />
            </b-col>
          </b-row>
        </b-container>
        <b-container fluid class="m-0 p-0">
          <b-row class="m-0 pt-2">
            <b-col xs="6" class="m-0 ps-0 pe-2">
              <SelectInput v-model="form.listingUserId" label="Listing User" :options="users" />
            </b-col>
            <b-col xs="6" class="m-0 ps-0 pe-0">
              <SelectInput v-model="form.ownerId" label="Item Owner" :options="owners" :required="true" />
            </b-col>
          </b-row>
        </b-container>

        <EbayCategoryChooser :key="form.ebayCategoryId" v-model="form.ebayCategoryId" @update:model-value="changeCategory" />
        <SpecificInput v-model="form.specifics" @update:model-value="changeSpecifics" />
        <b-container fluid class="section">
          <b-row>
            <b-col cols="11">
              <h1>Prompt</h1>
              <b-form-textarea v-model="form.prompt" rows="2" max-rows="10" />
            </b-col>
            <b-col>
              <b-button variant="primary" style="margin-top: 10px" @click="generatePrompt">Generate</b-button>
            </b-col>
          </b-row>
        </b-container>
        <TextInput
          v-model="form.title"
          label="Title"
          :max-size="75"
          :required="true"
          :max-length="75"
          :min-length="50"
          :check-state="true"
        />

        <b-container fluid class="p-0" style="margin-top: 10px">
          <b-row class="m-0 p-0">
            <b-col xs="3" class="m-0 ps-0 pe-2">
              <TextInput v-model="form.quantity" label="Quantity" />
            </b-col>
            <b-col xs="3" class="m-0 ps-0 pe-0">
              <TextInput v-model="form.quantitySold" label="Sold Quantity" />
            </b-col>
            <b-col xs="3" class="m-0 p-0">
              <DateInput v-model="form.soldAt" label="Sold At" />
            </b-col>
          </b-row>
        </b-container>
        <b-container fluid class="p-0" style="margin-top: 10px">
          <b-row class="m-0 p-0">
            <b-col xs="3" class="m-0 ps-0 pe-2">
              <TextInput v-model="form.price" label="Price" />
            </b-col>
            <b-col xs="3" class="m-0 p-0">
              <DateInput v-model="form.endedAt" label="Ended At" />
            </b-col>
          </b-row>
        </b-container>
        <b-container fluid class="p-0" style="margin-top: 10px">
          <b-row class="m-0 p-0">
            <b-col xs="3" class="m-0 ps-0 pe-2">
              <TextInput v-model="form.location" label="Location" />
            </b-col>
            <b-col xs="3" class="m-0 ps-0 pe-0">
              <TextInput v-model="form.ebayListingId" label="eBay Listing ID"
            /></b-col>
          </b-row>
        </b-container>

        <b-container fluid class="section">
          <h1>Description</h1>
          <b-form-textarea v-model="form.description" rows="5" max-rows="10" />
        </b-container>

        <b-container fluid class="m-0 p-0">
          <b-row class="m-0 p-0">
            <b-col xs="6" class="m-0 ps-0 pe-2">
              <ShippingInput :weight="form.weight" :size="form.size" />
            </b-col>
            <b-col xs="6" class="m-0 p-0">
              <b-container fluid class="m-0 p-0">
                <b-row class="m-0 p-0">
                  <b-col class="m-0 p-0">
                    <SelectInput
                      v-model="form.ebayConditionId"
                      label="Condition"
                      :options="conditions"
                      @update:model-value="changeSpecifics"
                    />
                  </b-col>
                  <b-col v-if="parseInt(form.ebayConditionId) === 4000" class="m-0 ps-0">
                    <SelectInput
                      v-model="form.ebayCardConditionValueId"
                      label="Card Condition"
                      :options="ebayCardConditionOptions"
                    />
                  </b-col>
                </b-row>
                <b-row class="m-0 pt-2">
                  <b-col class="m-0 p-0">
                    <SelectInput v-model="form.acquisitionId" label="Acquisition" :options="acquisitions" />
                  </b-col>
                </b-row>
              </b-container>
            </b-col>
          </b-row>
          <b-row>
            <b-col
              ><SelectInput
                v-model="form.shippingType"
                label="Shipping Type"
                :options="shippingTypeOptions"
                @update:model-value="changeShippingType"
              />
            </b-col>
            <b-col><TextInput v-model="form.shippingPrice" label="Shipping Price" :disabled="true" /></b-col>
          </b-row>
        </b-container>

        <b-row fluid class="m-0 p-0">
          <b-col xs="5" class="m-0 ps-0 pe-2">
            <CameraInput @photo-taken="photoTaken" />
          </b-col>
          <b-col xs="auto" class="m-0 ps-0 pe-0">
            <ImageView
              :images="form.images"
              :edit="true"
              @delete-image="deleteImage"
              @move-image-left="moveImageLeft"
              @move-image-right="moveImageRight"
            />
          </b-col>
        </b-row>

        <b-button type="submit" variant="primary" style="margin-top: 10px">Update</b-button>
      </b-form>
    </b-card-body>
  </b-card>
</template>

<script>
import EbayCategoryChooser from "@/components/EbayCategoryChooser";
import SpecificInput from "@/components/SpecificInput";
import ShippingInput from "@/components/ShippingInput";
import itemUtils from "./itemUtils";
import ImageView from "@/components/ImageView";
import CameraInput from "@/components/CameraInput";
import TextInput from "@/components/TextInput";
import SelectInput from "@/components/SelectInput";
import DateInput from "@/components/DateInput";

import api from "@/api";
import util from "@/util";
import axios from "axios";

export default {
  components: {
    EbayCategoryChooser,
    SpecificInput,
    ShippingInput,
    ImageView,
    CameraInput,
    SelectInput,
    TextInput,
    DateInput,
  },
  data() {
    return {
      camera: false,
      users: [],
      owners: [],
      shippingDiscount: 0.8,
      imageSortKeys: [],
      template: undefined,
      templates: [],
      templateOptions: [],
      shippingTypeOptions: [],
      conditions: [],
      ebayCardConditionOptions: [],
      acquisitions: [],
      form: {
        title: "",
        quantity: 1,
        price: 0.0,
        location: "",
        listingUserId: this.$cookie.get("userId"),
        ebayCategoryId: 0,
        ebayConditionId: 0,
        ebayCardConditionValueId: "",
        shippingCost: 0.0,
        shippingType: "99",
        soldAt: "",
        endedAt: "",
        ownerId: "",
        oldTemplateId: "",
        templateId: "",
        acquisitionId: "",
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
    identifyNoteLines() {
      return (this.form.identifyNotes || "").split("\n").filter((line) => line.trim());
    },
    identifyLookupLines() {
      return (this.form.identifyLookups || "").split("\n").filter((line) => line.trim());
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
    // The category can be picked by hand, set by a template or come with the
    // saved item; the condition choices follow it in every case.
    "form.ebayCategoryId"(categoryId) {
      this.loadConditions(categoryId);
    },
  },

  async created() {
    const itemId = this.$route.params.id;
    const token = this.$cookie.get("token");
    this.token = token;
    if (!this.token) {
      this.$router.push({ path: "/login" });
      return;
    }
    this.templates = await api.getTemplates(token);
    this.templateOptions = await util.getTemplateOptions(token);
    this.shippingTypeOptions = util.getShippingTypeOptions();
    this.users = await util.getUserOptions(token);
    this.owners = await util.getOwnerOptions(token);
    this.acquisitions = await util.getAcquisitionOptions(token);
    this.ebayCardConditionOptions = [
      { value: "400010", text: "Mint/Unplayed" },
      { value: "400015", text: "Lightly Played" },
      { value: "400016", text: "Moderately Played" },
      { value: "400017", text: "Heavily Played" },
    ];

    this.template = this.templates.filter((template) => template.id === this.form.templateId)[0];

    this.form = await api.getItem(token, itemId);
    // Remove the ID from the title
    this.form.title = this.form.title.slice(0, -5);
    this.form.shippingType = String(this.form.shippingType ?? 99);
    this.form.ebayCardConditionValueId = this.form.ebayCardConditionValueId
      ? String(this.form.ebayCardConditionValueId)
      : "";
    this.form.oldTemplateId = this.form.templateId;
    // Handle no template issue more gracefully
    if (this.form.templateId === "0") {
      this.form.templateId = "";
    }

    this.ensureCardConditionSelection();

    this.imageSortKeys = this.form.images.map((_, index) => this.generateSequentialKey(index));
  },
  methods: {
async generatePrompt() {
      try {
        const enrichedPrompt = await this.enrichPromptWithScryfall(this.form.prompt);
        const payload = {
          prompt: enrichedPrompt,
          // What was read from a Lucida draft's photos; the server passes on
          // the notes about the item itself as facts for the writing.
          notes: this.form.identifyNotes || undefined,
          lookups: this.form.identifyLookups || undefined,
        };

          // 🔥 Ensure specifics is an array of { key, value }
        payload.specifics = this.form.specifics.map(specific => ({
          key: specific.key,
          value: specific.value,
        }));

        // Call the API (modify endpoint accordingly)
        const response = await api.generateListing(this.token, payload);

        // Update form values with the response
        if (response) {
          this.form.title = response.title || this.form.title;
          this.form.description = response.description || this.form.description;
          this.form.specifics = response.specifics || this.form.specifics;
        }

        this.$toast.success("Generated listing successfully!");
      } catch (error) {
        this.$toast.error("Failed to generate listing: " + (error.response?.data?.message || error.message));
        console.error(error);
      }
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
          this.ensureCardConditionSelection();
        }
      } catch (err) {
        console.error(err);
      }
    },
    async changeCategory(event) {
      const oldSpecifics = this.form.specifics;
      const newSpecifics = await util.getEbaySpecifics(this.$cookie.get("token"), event);
      const combined = [...oldSpecifics, ...newSpecifics];
      const merged = combined.reduce((acc, obj) => {
        acc[obj["key"]] = { ...acc[obj["key"]], ...obj};
        return acc;
      }, {});

      this.form.specifics = [...Object.values(merged)].sort((a, b) => {
        const aRequired = a.required ? 1 : 0;
        const bRequired = b.required ? 1 : 0;
        return bRequired - aRequired;  // Sort in descending order of required
      });
      this.ensureCardConditionSelection();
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

      const dimensionalWeight = Math.ceil((length * width * height) / 166) || 0;
      const billableWeight = Math.max(1, Math.max(pounds, dimensionalWeight));
      const baseRate = 5;
      const perPoundRate = 2;
      const rawPrice = baseRate + perPoundRate * billableWeight;
      const discounted = rawPrice * this.shippingDiscount;
      this.form.shippingPrice = Number(Math.max(discounted, 4).toFixed(2));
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
    ensureCardConditionSelection() {
      if (parseInt(this.form.ebayConditionId) === 4000) {
        if (!this.form.ebayCardConditionValueId && this.ebayCardConditionOptions.length) {
          this.form.ebayCardConditionValueId = this.ebayCardConditionOptions[0].value;
        }
      } else {
        this.form.ebayCardConditionValueId = "";
      }
    },
    async addImages(event) {
      event.preventDefault();
      let files = [...event.target.files];
      files.sort((a, b) => a.name.localeCompare(b.name));
      for (const file of files) {
        const resized = await itemUtils.resizeImage(file);
        this.photoTaken({ data: resized, name: file.name });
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
    generateSequentialKey(index) {
      return index.toString().padStart(6, "0");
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
    async lookupProduct(upc) {
      if (upc.toString().length == 12) {
        const result = await api.lookupProduct(this.token, upc.toString());
        if (Object.keys(result).length > 0) {
          console.log(result);
          this.form.specifics = [];
          Object.keys(result).forEach((key) => {
            this.form.specifics.push({ key: key, value: String(result[key]).substring(0, 50) });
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
    changeTemplate(event) {
      if (event === "0") {
        this.template = 0;
        this.form.ebayCategoryId = 0;
        this.conditions = [];
        this.specifics = [];
        this.form.specifics = [];
        this.ensureCardConditionSelection();
      } else if (event !== this.form.oldTemplateId) {
        this.template = this.templates.filter((template) => template.id === event)[0];
        this.form.ebayCategoryId = this.template.ebayCategoryId;
        this.form.oldTemplateId = this.template.id;
        this.form.weight.pounds = this.template.shipWeightPounds || 0;
        this.form.weight.ounces = this.template.shipWeightOunces || 0;
        this.form.size.width = this.template.shipSizeWidthInches || 0;
        this.form.size.height = this.template.shipSizeHeightInches || 0;
        this.form.size.length = this.template.shipSizeDepthInches || 0;
        this.form.location = this.template.location || "";
        this.form.shippingType = String(this.template.shippingType ?? 99);
        this.changeShippingType(this.form.shippingType);
        this.ensureCardConditionSelection();
      }
    },
    async onSubmit(event) {
      event.preventDefault();

      this.payload = JSON.parse(JSON.stringify(this.form));

      this.payload.ebayCategoryId = parseInt(this.payload.ebayCategoryId);
      this.payload.ebayConditionId = parseInt(this.payload.ebayConditionId);
      this.payload.quantity = parseInt(this.payload.quantity);
      this.payload.quantitySold = parseInt(this.payload.quantitySold);

      if (this.payload.soldAt) {
        try {
          const date = new Date(this.payload.soldAt);
          this.payload.soldAt = date.toISOString();
        } catch {
          this.payload.soldAt = null;
        }
      } else {
        this.payload.soldAt = null;
      }

      if (this.payload.endedAt) {
        try {
          const date = new Date(this.payload.endedAt);
          this.payload.endedAt = date.toISOString();
        } catch {
          this.payload.endedAt = null;
        }
      } else {
        this.payload.endedAt = null;
      }

      this.payload.shipWeightPounds = parseInt(this.payload.weight.pounds);
      this.payload.shipWeightOunces = parseInt(this.payload.weight.ounces);

      this.payload.shipSizeWidthInches = parseInt(this.payload.size.width);
      this.payload.shipSizeHeightInches = parseInt(this.payload.size.height);
      this.payload.shipSizeDepthInches = parseInt(this.payload.size.length);

      this.payload.price = Number(this.payload.price).toFixed(2);
      this.payload.shippingType = parseInt(this.payload.shippingType);
      this.payload.shippingPrice = Number(this.payload.shippingPrice).toFixed(2);

      const token = this.$cookie.get("token");

      const itemId = this.$route.params.id.toString();

      const cardConditionValue = parseInt(this.form.ebayCardConditionValueId);
      if (!Number.isNaN(cardConditionValue)) {
        this.payload.ebayCardConditionValueId = cardConditionValue;
      } else {
        delete this.payload.ebayCardConditionValueId;
      }

      this.payload.specifics = JSON.stringify(this.payload.specifics);

      try {
        await api.updateItem(this.token, itemId, this.payload);
        this.$toast.success("Edit Item Successful");
        this.$router.push({ path: "/items" });
      } catch (err) {
        this.$toast.error("Edit Item Unsuccessful!</br>Reasons:</br>" + err.response, {
          duration: 0,
        });
        console.error(err);
      }

      if (this.form.ebayListingId) {
        try {
          const response = await api.updateEbayListing(token, itemId, {
            itemId: itemId,
          });
          console.log(response);
          this.$toast.success("Edit eBay Listing Successful");
          this.$router.push({ path: "/items" });
        } catch (err) {
          let messages = [];

          if (!err.response.data.message) {
            messages = [err.response.data.ShortMessage];
          } else {
            messages = err.response.data.message.map((msg) => {
              return msg.ShortMessage;
            });
          }

          const msgList = "<ul><li>" + messages.join("</li><li>") + "</ul></li>";

          this.$toast.error("Edit eBay Listing Unsuccessful!</br>Reasons:</br>" + msgList, {
            duration: 0,
          });
          console.error(err);
        }
      }
    },
  },
};
</script>
