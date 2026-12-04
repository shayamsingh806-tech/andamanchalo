import Link from "next/link";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  navigationMenuTriggerStyle,
} from "@/components/ui/navigation-menu";
import { mainNav } from "@/lib/site";
import { cn } from "@/lib/utils";

/** Desktop navigation (lg and up). Mobile uses <MobileNav />. */
export function MegaMenu({ className }: { className?: string }) {
  return (
    <NavigationMenu aria-label="Main" className={className}>
      <NavigationMenuList>
        {mainNav.map((item) =>
          "href" in item ? (
            <NavigationMenuItem key={item.label}>
              <NavigationMenuLink asChild className={navigationMenuTriggerStyle()}>
                <Link href={item.href}>{item.label}</Link>
              </NavigationMenuLink>
            </NavigationMenuItem>
          ) : (
            <NavigationMenuItem key={item.label}>
              <NavigationMenuTrigger>{item.label}</NavigationMenuTrigger>
              <NavigationMenuContent>
                <div
                  className={cn(
                    "grid gap-6 p-4",
                    item.sections.length > 1 ? "w-[34rem] grid-cols-2" : "w-[20rem] grid-cols-1",
                  )}
                >
                  {item.sections.map((section) => (
                    <div key={section.title}>
                      <p className="px-2 pb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                        {section.title}
                      </p>
                      <ul className="grid gap-0.5">
                        {section.links.map((link) => (
                          <li key={link.href}>
                            <NavigationMenuLink asChild>
                              <Link href={link.href} className="text-ink">
                                {link.label}
                              </Link>
                            </NavigationMenuLink>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
                {item.footer ? (
                  <div className="border-t bg-sand/60 px-4 py-2">
                    <NavigationMenuLink asChild>
                      <Link href={item.footer.href} className="font-medium text-lagoon-700">
                        {item.footer.label} →
                      </Link>
                    </NavigationMenuLink>
                  </div>
                ) : null}
              </NavigationMenuContent>
            </NavigationMenuItem>
          ),
        )}
      </NavigationMenuList>
    </NavigationMenu>
  );
}
