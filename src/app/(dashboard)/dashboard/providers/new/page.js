"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Card, Button, Input, PageHeader, Select, Toggle } from "@/shared/components";
import { AI_PROVIDERS, AUTH_METHODS } from "@/shared/constants/config";

const providerOptions = Object.values(AI_PROVIDERS).map((p) => ({
  value: p.id,
  label: p.name,
}));

const authMethodOptions = Object.values(AUTH_METHODS).map((m) => ({
  value: m.id,
  label: m.name,
}));

export default function NewProviderPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    provider: "",
    authMethod: "api_key",
    apiKey: "",
    displayName: "",
    isActive: true,
  });
  const [errors, setErrors] = useState({});

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: null }));
    }
  };

  const validate = () => {
    const newErrors = {};
    if (!formData.provider) newErrors.provider = "Please select a provider";
    if (formData.authMethod === "api_key" && !formData.apiKey) {
      newErrors.apiKey = "API Key is required";
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setLoading(true);
    try {
      const response = await fetch("/api/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      if (response.ok) {
        router.push("/dashboard/providers");
      } else {
        const data = await response.json();
        setErrors({ submit: data.error || "Failed to create provider" });
      }
    } catch (error) {
      setErrors({ submit: "An error occurred. Please try again." });
    } finally {
      setLoading(false);
    }
  };

  const selectedProvider = AI_PROVIDERS[formData.provider];

  return (
    <div className="min-w-0">
      {/* Header */}
      <div className="mb-6">
        <Link
          href="/dashboard/providers"
          className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-text-main transition-colors mb-3"
        >
          <span className="material-symbols-outlined text-[18px]">arrow_back</span>
          Back to Providers
        </Link>
        <PageHeader
          title="Add New Provider"
          subtitle="Configure a new AI provider to use with your applications."
        />
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="grid items-start gap-4 md:grid-cols-2">
        <Card padding="none" className="flex min-w-0 flex-col gap-4 p-4 sm:p-6">
          <h2 className="font-heading text-xl font-semibold">Provider Details</h2>
          {/* Provider Selection */}
          <Select
            label="Provider"
            options={providerOptions}
            value={formData.provider}
            onChange={(e) => handleChange("provider", e.target.value)}
            placeholder="Select a provider"
            error={errors.provider}
            required
          />

          {/* Provider Info */}
          {selectedProvider && (
            <Card.Section className="flex items-center gap-3 bg-field">
              <div
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-primary-ink"
              >
                <span
                  aria-hidden="true"
                  className="material-symbols-outlined text-xl"
                >
                  {selectedProvider.icon}
                </span>
              </div>
              <div>
                <p className="font-medium">{selectedProvider.name}</p>
                <p className="text-sm text-text-muted">
                  Selected provider
                </p>
              </div>
            </Card.Section>
          )}

          <Input
            label="Display Name"
            placeholder="e.g., Production API, Dev Environment"
            value={formData.displayName}
            onChange={(e) => handleChange("displayName", e.target.value)}
            hint="Optional. A friendly name to identify this configuration."
          />

          <Card.Section>
            <Toggle
              checked={formData.isActive}
              onChange={(checked) => handleChange("isActive", checked)}
              label="Active"
              description="Enable this provider for use in your applications"
            />
          </Card.Section>
        </Card>

        <Card padding="none" className="flex min-w-0 flex-col gap-4 p-4 sm:p-6">
          <h2 className="font-heading text-xl font-semibold">Authentication</h2>
          {/* Auth Method */}
          <fieldset className="min-w-0">
            <legend className="mb-2 text-sm font-medium">
              Authentication Method <span className="text-danger">*</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {authMethodOptions.map((method) => (
                <button
                  key={method.value}
                  type="button"
                  aria-pressed={formData.authMethod === method.value}
                  onClick={() => handleChange("authMethod", method.value)}
                  className={`flex flex-1 items-center justify-center gap-2 rounded-lg border p-3 transition-colors focus-visible:outline-none focus-visible:shadow-focus ${
                    formData.authMethod === method.value
                      ? "border-primary-ink bg-primary/10 text-primary-ink"
                      : "border-border bg-field hover:border-primary-ink"
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px] text-text-muted">
                    {method.value === "api_key" ? "key" : "lock"}
                  </span>
                  <span className="font-medium">{method.label}</span>
                </button>
              ))}
            </div>
          </fieldset>

          {/* API Key Input */}
          {formData.authMethod === "api_key" && (
            <Input
              label="API Key"
              type="password"
              placeholder="Enter your API key"
              value={formData.apiKey}
              onChange={(e) => handleChange("apiKey", e.target.value)}
              error={errors.apiKey}
              hint="Your API key will be encrypted and stored securely."
              required
              inputClassName="font-mono"
            />
          )}

          {/* OAuth2 Button */}
          {formData.authMethod === "oauth2" && (
            <Card.Section>
              <p className="text-sm text-text-muted mb-4">
                Connect your account using OAuth2 authentication.
              </p>
              <Button type="button" variant="secondary" icon="link">
                Connect with OAuth2
              </Button>
            </Card.Section>
          )}

          {/* Error Message */}
          {errors.submit && (
            <div className="p-4 rounded-lg border border-danger/25 bg-danger/10 text-danger-ink text-sm">
              {errors.submit}
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3 pt-4 border-t border-border">
            <Link href="/dashboard/providers" className="inline-flex h-8 items-center justify-center rounded-md px-4 text-sm font-medium text-text-muted hover:bg-surface-2 hover:text-text-main focus-visible:outline-none focus-visible:shadow-focus">
              Cancel
            </Link>
            <Button type="submit" loading={loading} fullWidth className="flex-1">
              Create Provider
            </Button>
          </div>
        </Card>
      </form>
    </div>
  );
}
