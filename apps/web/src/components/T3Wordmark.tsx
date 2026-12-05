import type { SVGProps } from "react";

export function T3Wordmark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="0 0 208 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M31 13C20 13 12 22 12 33V43C12 54 20 61 31 61C42 61 50 54 50 43V33C50 22 42 13 31 13Z"
        fill="var(--color-orange-50)"
        stroke="var(--color-orange-800)"
        strokeWidth="4.5"
        strokeLinejoin="round"
      />
      <path
        d="M12 34C8 28 11 22 17 20C17 12 24 9 30 14C36 8 44 12 43 20C51 20 54 28 50 35C46 32 43 31 40 32C36 28 31 27 27 31C22 29 17 30 12 34Z"
        fill="var(--color-orange-500)"
        stroke="var(--color-orange-800)"
        strokeWidth="4.5"
        strokeLinejoin="round"
      />
      <path
        d="M18 38C21 35 24 35 27 38M35 38C38 35 41 35 44 38"
        stroke="var(--color-orange-800)"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M21 45C21 43 23 42 24 42C26 42 28 43 28 45V46C28 48 26 49 24 49C23 49 21 48 21 46V45ZM34 45C34 43 36 42 38 42C40 42 41 43 41 45V46C41 48 40 49 38 49C36 49 34 48 34 46V45Z"
        fill="var(--color-orange-800)"
      />
      <path
        d="M25 54C29 58 34 58 38 54"
        stroke="var(--color-orange-800)"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M9 39C5 38 5 43 9 45L12 46V35L9 39ZM53 39C57 38 57 43 53 45L50 46V35L53 39Z"
        fill="var(--color-orange-300)"
        stroke="var(--color-orange-800)"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d="M72 18V47M73 21H84C91 21 93 25 93 30C93 35 90 38 84 38H73M84 38L95 48M103 29V38C103 45 107 49 114 49C121 49 125 45 125 38V29M151 18V38C151 45 147 49 140 49C133 49 129 45 129 38C129 31 133 27 140 27C145 27 149 30 151 34M160 29L170 49M180 29L170 49L165 59"
        fill="none"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
