"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    // Display info message when accessing main page directly
    // In production, this page will not be accessed directly
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="text-center max-w-md">
        <h1 className="text-2xl font-bold text-gray-800 mb-4">
          OTC Banking
        </h1>
        <p className="text-gray-600 mb-6">
          This page can only be accessed through the CRM system.
          <br />
          If you need direct access, please contact your CRM administrator.
        </p>
        <div className="text-sm text-gray-500">
          Contact: support@yourcompany.com
        </div>
      </div>
    </div>
  );
}
