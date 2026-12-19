"use server";

import { NextResponse } from "next/server";
import { resolveCliApiKey } from "../resolveApiKey.js";
import commentJson from "next/dist/compiled/comment-json";
import { exec } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import path from "path";
import { getCliToolDir } from "@/lib/cliToolPaths";
import os from "os";

const execAsync = promisify(exec);

const getConfigDir = () => getCliToolDir("opencode");
const getConfigPath = async () => {
  const configDir = await getConfigDir();
  const json = path.join(configDir, "opencode.json");
  const jsonc = path.join(configDir, "opencode.jsonc");
  for (const candidate of [json, jsonc]) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return json;
};

const checkBinaryInstalled = async () => {
  const isWindows = os.platform() === "win32";
  const env = isWindows
    ? { ...process.env, PATH: `${process.env.APPDATA}\\npm;${process.env.PATH}` }
    : process.env;
  try {
    await execAsync(isWindows ? "where opencode" : "which opencode", { windowsHide: true, env });
    return true;
  } catch {
    if (isWindows) return false;
    try {
      const binary = path.join(os.homedir(), ".opencode", "bin", "opencode");
      await fs.access(binary, fs.constants.X_OK);
      return (await fs.stat(binary)).isFile();
    } catch {
      return false;
    }
  }
};

const readConfig = async (configPath) => {
  let content;
  try {
    content = await fs.readFile(configPath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  try {
    const config = commentJson.parse(content);
    if (config && typeof config === "object" && !Array.isArray(config)) return config;
  } catch {
    // Parser errors can include the contents of the user's configuration.
  }
  throw new SyntaxError("Invalid OpenCode configuration");
};

const writeConfig = (configPath, config) =>
  fs.writeFile(configPath, commentJson.stringify(config, null, 2), { mode: 0o600 });

const hasMomanaConfig = (config) => {
  if (!config?.provider) return false;
  return !!config.provider["momana"];
};

// GET - Check opencode CLI and read current settings
export async function GET() {
  try {
    const configPath = await getConfigPath();
    let config = null;
    let hasConfig;
    try {
      config = await readConfig(configPath);
      hasConfig = config !== null;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      hasConfig = true;
    }
    const isInstalled = hasConfig || await checkBinaryInstalled();

    if (!isInstalled) {
      return NextResponse.json({
        installed: false,
        config: null,
        message: "OpenCode CLI is not installed",
      });
    }

    const providerConfig = config?.provider?.["momana"];
    const modelMap = providerConfig?.models || {};

    return NextResponse.json({
      installed: true,
      config: config && {
        provider: providerConfig ? { "momana": { options: { baseURL: providerConfig.options?.baseURL } } } : {},
        agent: { explorer: { model: config.agent?.explorer?.model } },
      },
      hasMomana: hasMomanaConfig(config),
      configPath,
        opencode: {
          models: Object.keys(modelMap),
          activeModel: config?.model?.startsWith("momana/") ? config.model.replace(/^momana\//, "") : null,
          baseURL: providerConfig?.options?.baseURL || null,
        },
    });
  } catch (error) {
    console.log("Error checking opencode settings:", error);
    return NextResponse.json({ error: "Failed to check opencode settings" }, { status: 500 });
  }
}

// POST - Apply Momana as openai-compatible provider (multi-model support)
export async function POST(request) {
  try {
    const { baseUrl, apiKey, model, models, activeModel, subagentModel } = await request.json();

    // Accept either `model` (string, legacy) or `models` (array of strings)
    const modelsArray = Array.isArray(models) ? models.slice() : (typeof model === "string" ? [model] : []);

    if (!baseUrl || modelsArray.length === 0) {
      return NextResponse.json({ error: "baseUrl and at least one model are required" }, { status: 400 });
    }

    const configDir = await getConfigDir();
    const configPath = await getConfigPath();

    await fs.mkdir(configDir, { recursive: true });

    const config = (await readConfig(configPath)) ?? {};

    const normalizedBaseUrl = baseUrl.endsWith("/v1") ? baseUrl : `${baseUrl}/v1`;
    const keyToUse = await resolveCliApiKey(apiKey);
    const effectiveSubagentModel = subagentModel || modelsArray[0];

    // Ensure provider object
    if (!config.provider) config.provider = {};

    // Preserve any existing momana provider entry and its models
    const existingProvider = config.provider["momana"] || { npm: "@ai-sdk/openai-compatible", options: {}, models: {} };

    // Merge options (overwrite baseURL/apiKey)
    existingProvider.options = {
      ...existingProvider.options,
      baseURL: normalizedBaseUrl,
      apiKey: keyToUse,
    };

    // Ensure models map exists
    existingProvider.models = existingProvider.models || {};

    // Add or update entries for all requested models
    for (const m of modelsArray) {
      if (!m || typeof m !== "string") continue;
      existingProvider.models[m] = { name: m, modalities: { input: ["text", "image"], output: ["text"] } };
    }

    // Save merged provider back
    config.provider["momana"] = existingProvider;

    // Set the active model: prefer explicit activeModel, else first of modelsArray
    // If activeModel is explicitly empty string, clear the model
    if (activeModel === "") {
      config.model = "";
    } else {
      const finalActive = activeModel || modelsArray[0];
      if (finalActive) {
        config.model = `momana/${finalActive}`;
      }
    }

    // Add subagent configuration
    if (!config.agent) config.agent = {};
    config.agent.explorer = {
      description: "Fast explorer subagent for codebase exploration",
      mode: "subagent",
      model: `momana/${effectiveSubagentModel}`,
    };

    await writeConfig(configPath, config);

    return NextResponse.json({
      success: true,
      message: "OpenCode settings applied successfully!",
      configPath,
    });
  } catch (error) {
    console.log("Error applying opencode settings:", error);
    return NextResponse.json({ error: "Failed to apply settings" }, { status: 500 });
  }
}

// PATCH - Update specific settings (e.g., clear active model)
export async function PATCH(request) {
  try {
    const { clearActiveModel } = await request.json();
    const configPath = await getConfigPath();

    const config = await readConfig(configPath);
    if (!config) return NextResponse.json({ success: true, message: "No config file found" });

    if (clearActiveModel === true) {
      // Clear active model but keep models in the list
      if (config.model?.startsWith("momana/")) {
        config.model = "";
      }
    }

    await writeConfig(configPath, config);

    return NextResponse.json({
      success: true,
      message: "Settings updated",
    });
  } catch (error) {
    console.log("Error patching opencode settings:", error);
    return NextResponse.json({ error: "Failed to patch settings" }, { status: 500 });
  }
}

// DELETE - Remove Momana provider or specific models from config
export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const modelToRemove = searchParams.get("model");
    const configPath = await getConfigPath();

    const config = await readConfig(configPath);
    if (!config) return NextResponse.json({ success: true, message: "No config file to reset" });

    // If specific model provided, remove just that model
    if (modelToRemove && config.provider?.["momana"]?.models) {
      delete config.provider["momana"].models[modelToRemove];
      
      // If no models left, remove the provider
      if (Object.keys(config.provider["momana"].models).length === 0) {
        delete config.provider["momana"];
        if (config.model?.startsWith("momana/")) delete config.model;
      } else if (config.model === `momana/${modelToRemove}`) {
        // If removed model was active, switch to first remaining model
        const remainingModels = Object.keys(config.provider["momana"].models);
        config.model = `momana/${remainingModels[0]}`;
      }
    } else {
      // No specific model - remove entire momana provider
      if (config.provider) delete config.provider["momana"];
      if (config.model?.startsWith("momana/")) delete config.model;
    }

    // Remove subagent configuration
    if (config.agent?.explorer?.model?.startsWith("momana/")) {
      delete config.agent.explorer;
      // Clean up empty agent object
      if (Object.keys(config.agent).length === 0) delete config.agent;
    }

    await writeConfig(configPath, config);

    return NextResponse.json({
      success: true,
      message: modelToRemove ? `Model "${modelToRemove}" removed` : "Momana settings removed from OpenCode",
    });
  } catch (error) {
    console.log("Error resetting opencode settings:", error);
    return NextResponse.json({ error: "Failed to reset opencode settings" }, { status: 500 });
  }
}
