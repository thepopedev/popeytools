import js from "@eslint/js";

/**
 * Conservative ES3 ESLint 10 flat configuration for Adobe After Effects
 * ExtendScript host files (.jsx / .js).
 *
 * NOTE: ESLint 10 defaults sourceType to "module", which is invalid with
 * ecmaVersion: 3. Both ecmaVersion: 3 and sourceType: "script" must be set.
 */
export default [
  {
    ignores: ["dist/**", "node_modules/**", "cep/**", "src/ui/**", "src/shared/**", "scripts/**"],
  },
  js.configs.recommended,
  {
    files: ["src/host/**/*.jsx", "src/host/**/*.js"],
    languageOptions: {
      ecmaVersion: 3,
      sourceType: "script",
      globals: {
        $: "readonly",
        app: "readonly",
        alert: "readonly",
        confirm: "readonly",
        prompt: "readonly",
        Folder: "readonly",
        File: "readonly",
        BridgeTalk: "readonly",
        ExternalObject: "readonly",
        Socket: "readonly",
        UnitValue: "readonly",
        Window: "readonly",
        ScriptUI: "readonly",
        CompItem: "readonly",
        FolderItem: "readonly",
        FootageItem: "readonly",
        Layer: "readonly",
        AVLayer: "readonly",
        TextLayer: "readonly",
        ShapeLayer: "readonly",
        CameraLayer: "readonly",
        LightLayer: "readonly",
        Property: "readonly",
        PropertyGroup: "readonly",
        PropertyType: "readonly",
        PropertyValueType: "readonly",
        MaskPropertyGroup: "readonly",
        KeyframeEase: "readonly",
        KeyframeInterpolationType: "readonly",
        BlendingMode: "readonly",
        ParagraphJustification: "readonly",
        System: "readonly",
      },
    },
    rules: {
      "no-undef": "error",
      "no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
      "no-redeclare": "error",
      "no-dupe-keys": "error",
      "no-unreachable": "error",
      "no-trailing-spaces": "off",
      eqeqeq: ["warn", "smart"],
      "comma-dangle": ["error", "never"],
      "quote-props": ["error", "as-needed", { keywords: true }],
    },
  },
];
